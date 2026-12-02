'use client'

import { useState, useMemo, useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { toast } from 'sonner'
import { format } from 'date-fns'
import { ja } from 'date-fns/locale'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Pagination } from '@/components/ui/pagination'
import { Plus, Pencil, Trash2, ChevronLeft, ChevronRight, X, Table2, FileEdit, RefreshCw } from 'lucide-react'
import Link from 'next/link'
import { cn } from '@/lib/utils'
import { calcPlatformAmount, calcPlatformFormulaAmount, parsePlatformSettings, type PlatformKey } from '@/lib/platform-earnings'
import { effectiveRewardRate, parsePlatformRewardRates, customItemsTotal, includedInSalesTotal, parseCustomItems } from '@/lib/reward-rate'
import { NOTICE_ITEM_UNIT_LABEL } from '@/components/settings/notice-item-templates'
import { parseNoticeItemConfig } from '@/lib/notice-template'
import { usePagination } from '@/hooks/use-pagination'
import type { Database } from '@/lib/supabase/database.types'

type SaleInsert = Database['public']['Tables']['sales']['Insert']

interface Sale {
  id: string; cast_id: string; date: string; amount: number | string; notes: string | null
  // 「固定単価を使う」設定でも売上は計算式モードの換算結果を使うための専用カラム。
  // null（過去データ）はamountをそのまま売上として扱う
  sales_amount: number | string | null
  platform: string; raw_units: number | string | null
  is_daily_payment: boolean; rate_override: number | string | null; reward_rate_override: number | string | null
  daily_payment_at: string | null
  worked_hours: number | string | null
  bonus: number | string; deduction: number | string
  usd_amount: number | string | null; fx_rate_snapshot: number | string | null
  custom_items: unknown
  cast: { display_name: string | null } | null
}

// datetime-local inputは秒・タイムゾーンなしの "yyyy-MM-ddTHH:mm" 形式を要求する
function toDatetimeLocal(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

interface Props {
  casts: { id: string; display_name: string | null; reward_rate: number | string; platform_reward_rates: unknown; daily_payment_reward_rate: number | string | null; platform_daily_payment_reward_rates: unknown }[]
  sales: Sale[]
  storeId: string
  userId: string
  storeSettings: {
    usd_jpy_rate: number | null
    usd_jpy_auto_fetch: boolean
    usd_jpy_adjustment: number
    platform_settings: unknown
    enabled_platforms: string[]
    notice_item_config: unknown
  } | null
  year: number
  month: number
  stageNamesByCastId: Record<string, string[]>
  itemTemplates: { id: string; label: string; unit: string; include_in_sales: boolean }[]
  /** 売上合計への反映対象ラベル。無効化した項目の過去データも他画面と同じ集計にするため、itemTemplatesとは別にis_active無関係で渡す */
  includedInSalesLabels: string[]
}

const PLATFORM_LABEL: Record<string, string> = {
  manual: '手入力', stripchat: 'STRIPCHAT', fc2: 'FC2', dxlive: 'DXライブ',
}

// 「固定単価を使う」設定の行はsales_amountが女子給計算用のamountと異なる（売上は計算式ベース）。
// null（過去データ）はamountをそのまま売上として扱うフォールバック
function salesAmountOf(s: { amount: number | string; sales_amount: number | string | null }): number {
  return s.sales_amount != null ? Number(s.sales_amount) : Number(s.amount)
}

function defaultDateFor(year: number, month: number): string {
  const now = new Date()
  const isCurrentMonth = now.getFullYear() === year && now.getMonth() + 1 === month
  return isCurrentMonth ? format(now, 'yyyy-MM-dd') : `${year}-${String(month).padStart(2, '0')}-01`
}


// 日払いの報酬率上書き（%）は同じ値を繰り返し使うことが多いため、店舗ごとにブラウザへ保存し次回から選べるようにする
function rateTemplateKey(storeId: string): string {
  return `sales-reward-rate-override-templates:${storeId}`
}
function loadRateTemplates(storeId: string): number[] {
  try {
    const raw = localStorage.getItem(rateTemplateKey(storeId))
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}
function saveRateTemplate(storeId: string, value: number): number[] {
  const next = [value, ...loadRateTemplates(storeId).filter(v => v !== value)].slice(0, 8)
  try {
    localStorage.setItem(rateTemplateKey(storeId), JSON.stringify(next))
  } catch {
    // localStorageが使えない環境ではテンプレ保存を諦める（機能自体への影響はない）
  }
  return next
}

// スプレッドシートからのコピペを想定した一括登録行。列の並びは可視の表の並び（pasteColumns）と対応させる
// （プラットフォームは行ごとに個別設定するため、貼り付け列の対応には含めない）
interface BulkRow {
  id: string
  date: string
  castName: string
  platform: 'manual' | PlatformKey
  amount: string
  // テンプレートID -> 入力値（円単位ならそのまま金額、プラットフォーム単位なら数量）
  customItems: Record<string, string>
  worked_hours: string
  bonus: string
  deduction: string
  notes: string
}
type BulkFixedColumn = 'date' | 'castName' | 'platform' | 'amount' | 'worked_hours' | 'bonus' | 'deduction' | 'notes'

export function SalesInput({ casts, sales: initialSales, storeId, userId, storeSettings, year, month, stageNamesByCastId, itemTemplates, includedInSalesLabels: includedInSalesLabelsProp }: Props) {
  const emptyForm = useMemo(() => ({
    cast_id: '', date: defaultDateFor(year, month),
    platform: 'manual' as 'manual' | PlatformKey,
    amount: '', raw_units: '',
    is_daily_payment: false, rate_override: '', reward_rate_override: '', daily_payment_at: '',
    notes: '', worked_hours: '', bonus: '', deduction: '',
    custom_items: [] as { templateId: string; label: string; unit: string; rawUnits: string; amount: string; origAmount?: number; origSalesAmount?: number }[],
  }), [year, month])
  const emptyBulkRow = (date?: string): BulkRow => ({
    id: crypto.randomUUID(), date: date ?? defaultDateFor(year, month),
    castName: '', platform: 'manual', amount: '',
    customItems: Object.fromEntries(itemTemplates.map(t => [t.id, ''])),
    worked_hours: '', bonus: '', deduction: '', notes: '',
  })
  // その月の全日分の行を用意する（まとめて登録は「1ヶ月分を一気に埋める」用途が中心のため）
  const daysInMonthRows = (): BulkRow[] => {
    const count = new Date(year, month, 0).getDate()
    return Array.from({ length: count }, (_, i) =>
      emptyBulkRow(`${year}-${String(month).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`)
    )
  }
  const [sales, setSales] = useState(initialSales)
  const [form, setForm] = useState(emptyForm)
  // キャストの主な源氏名（display_name）と追加の源氏名、どれを選んでも同じキャストとして登録できるようにする
  const castOptions = useMemo(() => casts.flatMap(c => [
    { key: c.id, castId: c.id, label: c.display_name ?? c.id },
    ...(stageNamesByCastId[c.id] ?? []).map((name, i) => ({ key: `${c.id}#${i}`, castId: c.id, label: name })),
  ]), [casts, stageNamesByCastId])
  const [castOptionKey, setCastOptionKey] = useState('')
  const enabledPlatforms = storeSettings?.enabled_platforms ?? ['stripchat', 'fc2', 'dxlive']
  const [editing, setEditing] = useState<Sale | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [mode, setMode] = useState<'single' | 'bulk'>('single')
  const [bulkRows, setBulkRows] = useState<BulkRow[]>(() => daysInMonthRows())
  // 219節（Codex点検5回目で指摘）：handleBulkSubmitの完了処理（awaitをまたぐ）は、関数が
  // 呼ばれた時点のbulkRows（クロージャ）を直接読むと、その間に行われた編集・新規入力を
  // 反映できない。setBulkRowsの関数形式のupdaterは、このコンポーネントの実際の環境では
  // 呼び出し直後に同期的へは評価されない（Reactのバッチ処理の都合）ため、updaterの中だけで
  // 判定した結果を直後の行（setDialogOpen等）で読むことはできない。ダイアログを閉じるかどうか
  // の判定のような「setBulkRows以外の処理にも必要な、最新のbulkRowsを使った判定」のために、
  // refで最新値を同期的に参照できるようにする（実際の書き換え自体は、このref経由ではなく
  // 必ずsetBulkRowsの関数形式updater内で、その時点でReactが渡す値に対して行う）
  const bulkRowsRef = useRef(bulkRows)
  useEffect(() => { bulkRowsRef.current = bulkRows }, [bulkRows])
  const [bulkSaving, setBulkSaving] = useState(false)
  // 219節（Codex点検6回目で指摘）：bulkSavingはこのタブ全体で共有する単一のフラグのため、
  // 「元の送信を確認対象へ切り替えた後、別の新しい日付でまとめて登録をもう一度行う」場合、
  // 新しい送信がbulkSaving(true)で入力欄・送信ボタンを塞いでいる間に、古い送信の完了処理
  // （応答が遅れて返ってきただけで、新しい送信とは無関係）がsetBulkSaving(false)を呼ぶと、
  // 新しい送信がまだ処理中にもかかわらず画面の保護が解除されてしまう（その隙に同じ内容で
  // もう一度「まとめて登録」を押せると、別のattempt_idで実際に二重登録になりうる）。
  // 「現在、どの送信試行がbulkSavingを保持しているか」をこのrefで管理し、各送信試行の
  // 完了処理は、自分がまだ現在の保持者である場合に限ってbulkSavingを解除する
  const activeBulkSubmissionTokenRef = useRef<string | undefined>(undefined)
  function releaseBulkSavingIfActive(token: string | undefined) {
    if (activeBulkSubmissionTokenRef.current !== token) return
    activeBulkSubmissionTokenRef.current = undefined
    setBulkSaving(false)
  }
  // P1/P2修正（189節Codex点検2回目の指摘）：通信結果が不明（timeout・ゲートウェイ失敗）に
  // なった直後は、元の送信がサーバー側でまだ処理中（コミット未確定）の可能性があり、直後に
  // 取得したプレビューが「無い」と出ても、それを根拠に自動で再送してはならない（固定秒数の
  // 待機やボタンの一時無効化だけでは解決しない）。既存の`sales`テーブルにはこの重複を防ぐ
  // 仕組み（unique制約・idempotencyキー等）が無く、今回は新規migration無しが前提のため追加
  // しない。そのため「対象期間が確認待ちのまま重なる送信」は、実際に通信する前にブロックし、
  // 再送できる経路自体を閉じる。確認待ちから外す（解決する）操作はINSERTを一切行わない、
  // 管理者による明示的な操作のみとする（自動では絶対に再送しない）。複数の送信がそれぞれ
  // 別々に不明になった場合（重なる日付・離れた日付のいずれも）に備え、単一の値ではなく
  // 配列で保持し、互いに独立して確認・解決できるようにする。
  // Codex点検（2回目）で指摘：確認待ちを追加した直後、プレビュー取得が完了する前の初期値
  // （空配列）が「見つかりませんでした（＝確認済み）」と区別できず、取得中・取得失敗の
  // いずれでも「確認済みにする」を押せてしまっていた。loading状態を明示的に持ち、確認できて
  // いない間（loading中・refreshFailed中）は解除を禁止する
  // inFlight: 送信応答をまだ待っている最中かどうか（190節Codex点検・残存P1対応）。true の間は
  // どのタブから見てもプレビュー取得・「確認済みにする」の対象にしない（まだ結果が無いものを
  // 「確認済み」にできてしまうと、応答が返った時点で二重登録になりうるため）。claimedAtは
  // inFlightにした時刻（ms）。経過時間だけで自動的にinFlightを解除することはしない
  // （Codex再点検で指摘：経過時間だけでは元の送信が本当に止まっているとは言えないため）。
  // 長時間応答が無い場合の救済は、管理者の明示的な操作のみで行う（下記のreconcileWithStubs・
  // UI側の「応答なしのため確認対象にする」ボタンを参照）
  // attemptId・payloads：§214の恒久対応（submit_bulk_sales RPC）用。送信試行を一意に
  // 識別するattempt_idと、その試行で実際に送信した明細をこの時点で確定して保持しておき、
  // 「同じ内容で送信し直す」操作で、別タブ・再読み込み後でも常に同じattempt_id・同じ内容で
  // 再送できるようにする（新規入力し直したものは別の送信として扱うため、ここには含めない）。
  // submittedRows：この送信試行がbulkRowsのどの行（とその時点の内容）を対象にしたかの
  // スナップショット（再送成功後に、まだ編集されていない行だけをbulkRowsから取り除くために
  // 使う。Codex点検（1回目）で検出：これを行わないと、再送成功後も同じ内容がフォームに
  // 残り、通常の「まとめて登録」ボタンを押すと別attempt_idで再度送信されてしまう。
  // Codex点検（2回目）で検出：idだけで一致させて無条件に取り除くと、ユーザーが
  // 再送前後にその行へ加えた未送信の編集（修正、または同じ行を別の新規入力に使い回した
  // 場合も含む）まで無警告で消えてしまう。そのため、現在の内容が送信時点のスナップショットと
  // 完全に一致する場合だけ取り除く）。
  // いずれも、旧バージョン（この恒久対応より前）が保存した確認待ちには存在しない
  // 場合があるため、無ければ空として扱う（undefinedを許容する。Codex点検で検出：
  // 必須として検証すると、デプロイ直後は旧バージョンが保存した確認待ちがまるごと
  // 消えてしまい、保護が外れる）。
  // 再送中もinFlightを再利用する（Codex点検で検出：再送専用の別フラグ（UIのみ・同一タブ
  // 限定）にすると、再送が完了する前に別タブ・このタブの「確認済みにする」で確認待ちを
  // 解除できてしまい、再送がそのまま実際に成立した場合に二重登録になる。既存のinFlightは
  // すでにlocalStorage・Web Locksで全タブ間に正しく同期されているため、これに相乗りする）
  type PendingRange = { id: string; from: string; to: string; claimedAt: number; preview: Sale[]; loading: boolean; refreshFailed: boolean; inFlight: boolean; inFlightToken?: string; attemptId?: string; payloads?: SaleInsert[]; submittedRows?: BulkRow[] }
  const [bulkPendingRanges, setBulkPendingRanges] = useState<PendingRange[]>([])

  function makeRangeId() { return `${Date.now()}-${Math.random().toString(36).slice(2)}` }
  // Codex点検（4回目）で指摘：対象期間の最小日〜最大日の「範囲」で重なりを見ると、
  // 実際には送信していない日付（例：1/10が確認待ちのとき、1/5と1/20だけの送信）まで
  // 無関係にブロックしてしまう。実際に送信する個々の日付だけを確認待ちの期間と比較する
  function datesOverlapPendingRange(dates: string[], range: { from: string; to: string }) {
    return dates.some(d => d >= range.from && d <= range.to)
  }
  function findOverlappingPendingRange(dates: string[], ranges: PendingRange[]) {
    return ranges.find(r => datesOverlapPendingRange(dates, r))
  }

  // Codex点検（4回目）で指摘：「入力内容を破棄」でダイアログを閉じた後にページ遷移・
  // 再読み込みされると、確認待ち（bulkPendingRanges）はReactのstateのみのため消えてしまい、
  // 元の送信がまだサーバー側で処理中でも、同じ日付へ無警告で再送できてしまう。新規migration
  // 無しで対応できる範囲として、確認待ちの対象期間（id・from・to。プレビュー本文は含めない）
  // だけをブラウザのlocalStorageへ保存し、再読み込み後も同じブラウザでは保護が続くようにする
  // （別ブラウザ・別端末からは引き続き保護されない。localStorageが使えない環境では諦める）
  // 190節Codex点検（残存P1対応・再点検で検出）：ページを閉じる・再読み込みする・クラッシュする
  // などでタブ自体が無くなると、そのタブは応答を受け取ってinFlightをfalseへ戻す処理
  // （markPendingRangeAmbiguous/releasePendingRange）を実行できず、inFlight=trueのまま
  // 永久に残ってしまい、対象期間が誰からも確認・解除できず恒久的にブロックされ続ける。
  // ただし、経過時間だけで「元のタブが消失した」と自動的に判定することはしない（Codex再点検で
  // 指摘：INSERTが実際にはまだ処理中なのに、経過時間だけで「もう進行中ではない」と扱ってしまうと、
  // 他タブが確認済みにして別の送信をした直後に、元の送信が実際に成立し二重登録になりうる）。
  // IN_FLIGHT_STALE_MSは、あくまで「管理者に手動での切り替えを提示し始めるまでの目安の時間」
  // であり、この値を超えても状態は自動では変わらない。実際に切り替えるのは、管理者が
  // 「応答なしのため確認対象にする」ボタンを明示的に押した場合のみ（markPendingRangeAmbiguous
  // を手動で呼ぶ。ボタンを押しても登録は一切行われない）
  const IN_FLIGHT_STALE_MS = 60_000
  // attemptId・payloads・submittedRows：submit_bulk_sales RPCの冪等性のキーと、その再送に
  // 使う明細・対象行の両方をlocalStorageへ保存する（from・toだけでは「同じ内容」を再送できない）。
  // いずれも旧バージョンが保存したスタブには存在しないため省略可能にする（下記参照）
  type PendingRangeStub = { id: string; from: string; to: string; inFlight: boolean; inFlightToken?: string; claimedAt: number; attemptId?: string; payloads?: SaleInsert[]; submittedRows?: BulkRow[] }
  function pendingRangesKey(storeId: string): string {
    return `sales-bulk-pending-ranges:${storeId}`
  }
  function loadPendingRangeStubs(storeId: string): PendingRangeStub[] {
    try {
      const raw = localStorage.getItem(pendingRangesKey(storeId))
      if (!raw) return []
      const parsed = JSON.parse(raw)
      if (!Array.isArray(parsed)) return []
      // attemptId・payloads・submittedRowsは、この恒久対応より前のバージョンが保存した
      // 確認待ちには存在しない。Codex点検で検出：これらを必須として検証すると、デプロイ
      // 直後は旧バージョンが保存した進行中・確認待ちの記録がまるごと無効な形式として
      // 捨てられ、保護（重なり判定・「確認済みにする」）が無警告で外れてしまう。
      // そのため、存在する場合だけ型を確認し、無ければそのまま（undefined）許容する
      return parsed.filter((r): r is PendingRangeStub =>
        typeof r?.id === 'string' && typeof r?.from === 'string' && typeof r?.to === 'string'
        && typeof r?.inFlight === 'boolean' && typeof r?.claimedAt === 'number'
        && (r?.attemptId === undefined || typeof r.attemptId === 'string')
        && (r?.payloads === undefined || Array.isArray(r.payloads))
        && (r?.submittedRows === undefined || Array.isArray(r.submittedRows)))
    } catch {
      return []
    }
  }
  // 戻り値は実際に保存できたかどうか。190節Codex点検（残存P2対応）：reconcileWithStubsは
  // localStorageの内容を正として画面表示用のstateを作り直すため、保存に失敗した確認待ちは
  // 次のreconcile（別の送信・再読み込み等）で消えてしまう（同一タブ内でも再送保護が外れる）。
  // そのため、保存できなかった場合は呼び出し側（claimPendingRange）で追加自体を失敗として扱う
  function writePendingRangeStubs(stubs: PendingRangeStub[]): boolean {
    try {
      localStorage.setItem(pendingRangesKey(storeId), JSON.stringify(stubs))
      return true
    } catch {
      return false
    }
  }

  // 219節（Codex点検3回目・P1対応）：再送（resubmitPendingRange）が同じidのinFlightTokenを
  // 引き継ぐと、そのid自体はそのまま残るため、元の送信の完了処理は「stubは存在するが
  // トークンが違う」ことで引き継ぎを検知できる（stillMineのs!==undefined分岐）。
  // しかし、その後に再送自身が成功・失敗して確認待ち自体を削除（releasePendingRange）すると、
  // 元の送信が後から完了した時点ではstub自体が無くなっており、「stubが無い＝自分のもの
  // （確認済みにする等で正常に解決済み。別node参照）」という既存の判定では、実際には
  // 引き継がれた後の削除を「無関係な解決」と誤認し、古い完了処理がもう一度成功・失敗の
  // 後処理（bulkRowsの書き換え等）を実行してしまう。stub自体が消えた後でも「このトークンは
  // 既に引き継がれて削除された」と判定できるよう、引き継ぎが起きた時点（claim時）に古い
  // トークンを別途localStorageへ記録しておく（ロックの中で書くため、同一タブ・他タブからの
  // 判定どちらにも使える）。
  // 219節（Codex点検4回目で指摘）：固定TTLで古い記録を期限切れにすると、それより長く
  // 遅れて返ってきた元の送信の完了処理が「もう記録が無い＝自分のもの」と誤判定し、再送後の
  // 新しい入力内容を消しうる（この仕組みが存在する理由自体が「応答がいつ返るか分からない」
  // ことへの対応であり、固定の期限とは原理的に相性が悪い）。そのため期限では消さず、この
  // 記録を実際に使い切った（＝自分がこの記録によって「引き継がれた」と判定し、処理を
  // 中断した）時点で、その完了処理自身がclearSupersededTokenで取り除く。元の送信・古い
  // 再送が最後まで一度も戻ってこなかった場合（タブを閉じた等）だけ記録が残り続けるが、
  // これは応答なしのため確認対象にする、を使うような稀な異常系に限られ、1件あたり
  // 数十バイトの文字列のため実害は無いと判断する
  function supersededTokensKey(storeId: string): string {
    return `sales-bulk-superseded-tokens:${storeId}`
  }
  function loadSupersededTokens(storeId: string): { token: string }[] {
    try {
      const raw = localStorage.getItem(supersededTokensKey(storeId))
      if (!raw) return []
      const parsed = JSON.parse(raw)
      if (!Array.isArray(parsed)) return []
      return parsed.filter((e): e is { token: string } => typeof e?.token === 'string')
    } catch {
      return []
    }
  }
  function writeSupersededTokens(storeId: string, entries: { token: string }[]) {
    try {
      localStorage.setItem(supersededTokensKey(storeId), JSON.stringify(entries))
    } catch {
      // 記録できなかった場合は何もしない（下のmarkTokenSupersededのコメント参照）
    }
  }
  // 呼び出し元（resubmitPendingRangeの引き継ぎ処理）がすでにwithPendingRangesLockの中にいる
  // 前提。書き込みに失敗しても（容量超過等）、この仕組みを追加する前と同じ挙動
  // （「stubが無ければ自分のもの」）に留まるだけで、新たな危険は増やさない
  function markTokenSuperseded(storeId: string, oldToken: string | undefined) {
    if (!oldToken) return
    writeSupersededTokens(storeId, [...loadSupersededTokens(storeId).filter(e => e.token !== oldToken), { token: oldToken }])
  }
  function isTokenSuperseded(storeId: string, token: string | undefined): boolean {
    if (!token) return false
    return loadSupersededTokens(storeId).some(e => e.token === token)
  }
  // 古い完了処理（元の送信・古い再送）が、上のisTokenSupersededで「引き継がれた」と判定して
  // 処理を中断する時点で呼ぶ。このトークンは以後二度と参照されないため、ここで取り除いて
  // よい（取り除かなくても正しさには影響しない。前述のTTL撤廃に伴う記録の整理のため）
  function clearSupersededToken(storeId: string, token: string | undefined) {
    if (!token) return
    const current = loadSupersededTokens(storeId)
    if (!current.some(e => e.token === token)) return
    writeSupersededTokens(storeId, current.filter(e => e.token !== token))
  }

  // 190節Codex点検（残存P2対応）：同一ブラウザの別タブからの二重登録を防ぐため、「確認待ちの
  // 読み取り→重なり判定→追記」をWeb Locks API（navigator.locks）で同一オリジンの全タブ間で
  // 相互排他する。対象はあくまで同一ブラウザ内であり、別端末・別ブラウザでのDB側の
  // 重複防止（unique制約・idempotencyキー等）は別の設計課題として台帳に残す。
  // 192節で検出：対応していないブラウザ・環境でロックなしのまま動作させると、相互排他が
  // 無いのに「保護できている」ように見える状態で送信できてしまい、別タブからの二重登録を
  // 防げない。localStorageへの保存失敗（storage-unavailable）と同様、保護の仕組みが
  // 働かない場合は送信そのものを拒否する（claimPendingRange側でfail closed）
  function getLockManager(): LockManager | undefined {
    if (typeof navigator === 'undefined' || !('locks' in navigator)) return undefined
    return navigator.locks
  }
  function pendingLockName(storeId: string): string {
    return `sales-bulk-pending-lock:${storeId}`
  }
  async function withPendingRangesLock<T>(fn: () => T | Promise<T>): Promise<T> {
    const locks = getLockManager()
    if (!locks) return fn()
    return locks.request(pendingLockName(storeId), () => fn())
  }

  const bulkPendingRangesRef = useRef(bulkPendingRanges)
  // この関数は画面表示用のstate・refだけを更新する（localStorageへの書き込みは行わない）。
  // id・from・toの一覧（＝localStorageに保存する内容）を変える操作は他タブと競合しうるため、
  // 必ずclaimPendingRange/releasePendingRangeを通す（最新のlocalStorage内容に対して
  // read-modify-writeする）。loading・previewなどこのタブだけが持つ表示用の状態更新はここで十分
  function updateBulkPendingRanges(updater: (prev: PendingRange[]) => PendingRange[]) {
    const next = updater(bulkPendingRangesRef.current)
    bulkPendingRangesRef.current = next
    setBulkPendingRanges(next)
  }

  // localStorage上の最新の確認待ち一覧（他タブでの追加・解決を含む）を画面表示へ反映する。
  // 190節Codex点検（残存P1対応）：inFlight中（送信応答待ち）の期間は、どのタブからも
  // プレビュー取得・「確認済みにする」の対象にしない。新規に見えたid、またはinFlightが
  // true→falseに変わったidだけプレビューを取得し直す（既に取得済みの内容はそのまま保持し、
  // 余計な再取得はしない）。skipFetchIdsは、呼び出し側（claimPendingRange等）が応答結果に
  // 応じて個別にプレビューを扱う対象を、ここでの自動取得から除外するためのもの
  function reconcileWithStubs(freshStubs: PendingRangeStub[], skipFetchIds: Set<string> = new Set()) {
    const byId = new Map(bulkPendingRangesRef.current.map(r => [r.id, r]))
    const toFetch: PendingRangeStub[] = []
    const next = freshStubs.map(s => {
      if (s.inFlight) {
        return { id: s.id, from: s.from, to: s.to, claimedAt: s.claimedAt, preview: [], loading: false, refreshFailed: false, inFlight: true, inFlightToken: s.inFlightToken, attemptId: s.attemptId, payloads: s.payloads, submittedRows: s.submittedRows }
      }
      const existing = byId.get(s.id)
      // 219節（Codex点検6回目で検出）：inFlightTokenを含めていなかったため、再構築（reconcile）
      // のたびにこのidの表示用状態からトークンが消えていた（claimPendingRangeが最初に
      // 返す値にしか載っていなかった）。この値は「応答なしのため確認対象にする」ボタンが
      // 現在bulkSavingを保持している送信試行を見分けるために参照するため、常にstub側
      // （localStorageの最新値）から引き継ぐ
      if (existing && !existing.inFlight) return { ...existing, inFlightToken: s.inFlightToken, attemptId: s.attemptId, payloads: s.payloads, submittedRows: s.submittedRows }
      if (!skipFetchIds.has(s.id)) toFetch.push(s)
      return { id: s.id, from: s.from, to: s.to, claimedAt: s.claimedAt, preview: [], loading: true, refreshFailed: false, inFlight: false, inFlightToken: s.inFlightToken, attemptId: s.attemptId, payloads: s.payloads, submittedRows: s.submittedRows }
    })
    bulkPendingRangesRef.current = next
    setBulkPendingRanges(next)
    toFetch.forEach(s => {
      void fetchPendingPreview(s.from, s.to).then(({ preview, failed }) => {
        updateBulkPendingRanges(prev => prev.map(x => (x.id === s.id ? { ...x, preview, loading: false, refreshFailed: failed } : x)))
      })
    })
  }

  // 対象期間を「進行中（inFlight）」の確認待ちとして追加できるか判定し、できる場合は追加する。
  // ロックの中でlocalStorageの最新内容（他タブでの追加を含む）を読み直して判定・追記するため、
  // このタブの手元のbulkPendingRangesが古い場合でも正しく重なりを検出できる。
  // 190節Codex点検（残存P2対応）：localStorageへの保存が確認できない場合は追加自体を失敗として
  // 返す（保存できない確認待ちを「追加できた」扱いにすると、次のreconcileで消えてしまうため）
  async function claimPendingRange(affectedDates: string[], from: string, to: string, payloads: SaleInsert[], submittedRows: BulkRow[]): Promise<
    | { ok: true; range: PendingRange }
    | { ok: false; reason: 'overlap'; overlap: PendingRangeStub }
    | { ok: false; reason: 'storage-unavailable' }
    | { ok: false; reason: 'lock-unavailable' }
    | { ok: false; reason: 'attempt-id-unavailable' }
  > {
    // 192節で検出：Web Locks APIが使えない環境では相互排他ができないため、保護できない
    // まま送信してしまう前にここで止める（ロック待ち自体に入らない）
    if (!getLockManager()) return { ok: false, reason: 'lock-unavailable' }
    // §214の恒久対応：送信試行ごとに一意なattempt_idをここで確定する（submit_bulk_sales RPCの
    // 冪等性キー）。crypto.randomUUIDが使えない環境では、サーバー側で有効なuuidとして
    // 扱えない値しか作れず、恒久対応の保護自体が働かないまま送信してしまうことになるため、
    // Web Locks未対応時と同様に送信そのものを拒否する（fail closed）
    if (typeof crypto === 'undefined' || typeof crypto.randomUUID !== 'function') {
      return { ok: false, reason: 'attempt-id-unavailable' }
    }
    const attemptId = crypto.randomUUID()
    // 219節（Codex点検P1対応）：この送信試行だけの識別子。再送がinFlightを引き継ぐ際に
    // 新しい値へ更新することで、「管理者が手動で確認対象へ切り替えた後も実際には処理中
    // だった元の送信」が、後から完了した時点でこの識別子の不一致を検知し、既に再送が
    // 引き継いだ確認待ちを誤って解除・確認待ちへ戻さないようにする
    const inFlightToken = crypto.randomUUID()
    return withPendingRangesLock(() => {
      const freshStubs = loadPendingRangeStubs(storeId)
      const overlap = freshStubs.find(s => datesOverlapPendingRange(affectedDates, s))
      if (overlap) return { ok: false, reason: 'overlap', overlap }
      const stub: PendingRangeStub = { id: makeRangeId(), from, to, inFlight: true, inFlightToken, claimedAt: Date.now(), attemptId, payloads, submittedRows }
      const nextStubs = [...freshStubs, stub]
      if (!writePendingRangeStubs(nextStubs)) return { ok: false, reason: 'storage-unavailable' }
      reconcileWithStubs(nextStubs, new Set([stub.id]))
      return { ok: true, range: { id: stub.id, from: stub.from, to: stub.to, claimedAt: stub.claimedAt, preview: [], loading: false, refreshFailed: false, inFlight: true, inFlightToken: stub.inFlightToken, attemptId: stub.attemptId, payloads: stub.payloads, submittedRows: stub.submittedRows } }
    })
  }

  // 進行中（inFlight）から「通信結果不明（確認待ち）」へ切り替える。ロックの中で最新の
  // localStorage内容に対して行うことで、他タブもこの変化を認識できるようにする
  // （190節Codex点検・残存P1対応：進行中のままにしておくと、他タブが古い「見つからない」
  // プレビューを根拠に誤って「確認済みにする」を押せてしまい、応答後に二重登録となりうる）
  // skipOwnFetch: handleBulkSubmit側では、この関数の直後に自分でfetchPendingPreviewを呼ぶため、
  // reconcileWithStubsの自動取得は不要（二重取得を避ける）。一方、UI側の「応答なしのため確認
  // 対象にする」ボタンから直接呼ぶ場合は、呼び出し元が別途取得することが無いため、
  // reconcileWithStubsの自動取得に任せる（省略時はこちら）
  // Codex点検で指摘：ここでのlocalStorage書き込み失敗（quota超過等）を無視すると、この
  // タブの表示だけが更新され、他タブ・再読み込み後は古い内容（進行中のまま）が残り続ける。
  // 書き込みに失敗した場合は、このタブの表示も更新せず、再読み込みでの手動解決を促す
  // guard: ロックの中で読み直した最新のstubを渡し、falseを返した場合は変更せず中止する
  // （219節Codex点検P1対応：元の送信・再送のどちらも同じstub idのinFlightを操作するため、
  // 呼び出し元が自分が開始した送信試行（inFlightToken）がまだ最新かどうかを確認できるようにする）
  async function markPendingRangeAmbiguous(
    id: string,
    options: { skipOwnFetch?: boolean; guard?: (target: PendingRangeStub | undefined) => boolean } = {}
  ): Promise<boolean> {
    let applied = false
    await withPendingRangesLock(() => {
      const current = loadPendingRangeStubs(storeId)
      if (options.guard && !options.guard(current.find(s => s.id === id))) {
        reconcileWithStubs(current)
        return
      }
      const freshStubs = current.map(s => (s.id === id ? { ...s, inFlight: false } : s))
      if (!writePendingRangeStubs(freshStubs)) {
        toast.error('確認待ちの状態を保存できませんでした。ブラウザのストレージ容量を確認し、ページを再読み込みしてから操作し直してください')
        return
      }
      applied = true
      reconcileWithStubs(freshStubs, options.skipOwnFetch ? new Set([id]) : undefined)
    })
    return applied
  }

  // 確認待ちから外す（ロックの中で、他タブ分も含めた最新内容に対して削除する）。
  // 同上の理由で、書き込みに失敗した場合はこのタブの表示も更新しない（他タブ・再読み込み後と
  // 食い違った「外れた」表示のまま放置しない）。
  // guard: ロックの中で読み直した最新のstubを渡し、falseを返した場合は削除せず中止する
  // （219節Codex点検P1対応：呼び出し元のReact state上のinFlightは他タブの変化に即時追従しない
  // ため、ロックを取った時点の最新状態で改めて判断する必要がある呼び出し元向け。再送・元の
  // 送信自身が完了時に自分のstubを外す呼び出しでは省略し、常に削除する）
  async function releasePendingRange(
    id: string,
    options: { guard?: (target: PendingRangeStub | undefined) => boolean } = {}
  ): Promise<boolean> {
    let released = false
    await withPendingRangesLock(() => {
      const current = loadPendingRangeStubs(storeId)
      if (options.guard && !options.guard(current.find(s => s.id === id))) {
        reconcileWithStubs(current)
        return
      }
      const freshStubs = current.filter(s => s.id !== id)
      if (!writePendingRangeStubs(freshStubs)) {
        toast.error('確認待ちの状態を保存できませんでした。ブラウザのストレージ容量を確認し、ページを再読み込みしてから操作し直してください')
        return
      }
      released = true
      reconcileWithStubs(freshStubs)
    })
    return released
  }

  useEffect(() => {
    reconcileWithStubs(loadPendingRangeStubs(storeId))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- マウント時に1回だけlocalStorageから復元する
  }, [])

  // 他タブでの確認待ちの追加・解決をこのタブの画面にも反映する（storageイベントは、
  // 書き込みを行った側のタブ自身には発火せず、別タブ・別ウィンドウにだけ届く仕様のため、
  // この画面表示の同期だけでは「書き込んだ側」の二重送信防止にはならない。実際の二重送信防止は
  // claimPendingRange側のロック＋localStorage読み直しで保証している）
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key !== pendingRangesKey(storeId)) return
      reconcileWithStubs(loadPendingRangeStubs(storeId))
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [storeId])

  // Codex再点検で指摘：IN_FLIGHT_STALE_MSの経過判定はレンダー時に都度計算するだけのため、
  // 他に状態変化が起きない限り再描画されず、「応答なしのため確認対象にする」ボタンが
  // 経過後も表示されないままになりうる。進行中の確認待ちがある間だけ、定期的に再描画して
  // この判定を更新する（表示のためだけの再描画で、状態そのものは変更しない）
  const [, forcePendingRangesRerender] = useState(0)
  useEffect(() => {
    if (!bulkPendingRanges.some(r => r.inFlight)) return
    const timer = setInterval(() => forcePendingRangesRerender(t => t + 1), 5000)
    return () => clearInterval(timer)
  }, [bulkPendingRanges])

  // 対象期間の登録状況を再取得する（通信結果不明の直後・再確認ボタン押下時の両方から呼ぶ）。
  // count: 'exact'で件数も取得し、PostgRESTの行数上限等で結果が途中で切られていないかを
  // 確認する（取得件数が全件数より少なければ、一部が欠けた一覧のまま「保存されていない」と
  // 誤認させる恐れがあるため、その場合も再取得失敗として扱う）
  async function fetchPendingPreview(from: string, to: string): Promise<{ preview: Sale[]; failed: boolean }> {
    setSalesLoading(true)
    const { data: freshRows, error: refreshError, count: freshCount } = await supabase.from('sales')
      .select('*, cast:users!sales_cast_id_fkey(display_name)', { count: 'exact' })
      .eq('store_id', storeId).gte('date', from).lte('date', to)
      .order('date', { ascending: false })
    setSalesLoading(false)
    const refreshIncomplete = !refreshError && freshCount != null && (freshRows?.length ?? 0) !== freshCount
    if (refreshError || refreshIncomplete) return { preview: [], failed: true }
    return { preview: freshRows ?? [], failed: false }
  }

  async function refreshPendingRange(id: string) {
    const target = bulkPendingRangesRef.current.find(r => r.id === id)
    if (!target) return
    updateBulkPendingRanges(prev => prev.map(r => (r.id === id ? { ...r, loading: true } : r)))
    const { preview, failed } = await fetchPendingPreview(target.from, target.to)
    updateBulkPendingRanges(prev => prev.map(r => (r.id === id ? { ...r, preview, loading: false, refreshFailed: failed } : r)))
  }

  // 管理者が内容（下のプレビュー、または通常の売上一覧）を自分で確認した上で、確認待ち一覧
  // からこの期間を外す。この操作自体はINSERTを一切行わない（自動再送ではない）。保存されて
  // いないと確認できた場合、再送したければこの操作の後で改めて必要な行だけ入力・送信する。
  // 元の送信が実際にはサーバー側で保存されていた場合に備え、本体の売上一覧・合計額へ
  // 反映されるよう、表示中の範囲を再取得する（Codex点検で指摘：この再取得を省くと、確認済み
  // にした後も一覧・合計額からその売上が永続的に欠落したままになる）
  async function resolvePendingRange(id: string) {
    // 219節（Codex点検P1対応）：このタブのReact state（range.inFlight）がまだ古いまま
    // ボタンが押せてしまった場合に備え、ロックの中で読み直した最新のinFlightを
    // 改めて確認する。他タブ等で既に再送が始まっていた場合は、確認待ちの保護を外さない
    const released = await releasePendingRange(id, { guard: target => !target?.inFlight })
    if (!released) {
      toast.error('再送が進行中のため、確認済みにする操作は適用されませんでした。再送の完了を待ってから操作し直してください')
      return
    }
    const reconciled = await fetchMainSalesRange(filterFrom || monthStart, filterTo || monthEnd)
    if (!reconciled) {
      toast.error('確認待ちから外しましたが、売上一覧の表示更新に失敗しました。最新の状態を見るにはページを再読み込みしてください')
    }
  }

  // Codex点検（2回目）で検出：再送成功後にbulkRowsから対象行を取り除く際、idだけで
  // 一致させると、ユーザーがその行へ加えた未送信の編集（送信時点から内容を変えている）
  // まで無警告で消えてしまう。送信時点のスナップショットと現在の内容が完全に一致する
  // 場合だけ「まだ編集されていない＝取り除いて良い」と判断する
  function bulkRowContentEqual(a: BulkRow, b: BulkRow): boolean {
    return a.date === b.date && a.castName === b.castName && a.platform === b.platform
      && a.amount === b.amount && a.worked_hours === b.worked_hours && a.bonus === b.bonus
      && a.deduction === b.deduction && a.notes === b.notes
      && JSON.stringify(a.customItems) === JSON.stringify(b.customItems)
  }

  // §214の恒久対応：元の送信と同じattempt_id・同じ明細で、submit_bulk_sales RPCへ
  // 改めて送信し直す。元の送信が実際には遅れて成立していた場合でも、サーバー側は同じ
  // attempt_idの2回目の呼び出しとして扱い、新規INSERTは行わず既に確定した明細をそのまま
  // 返す（＝最終的な保存件数・合計額は常に1回分になる）。この操作自体はクライアント側の
  // 事前チェック（一覧確認）に依存しない
  async function resubmitPendingRange(id: string) {
    const target = bulkPendingRangesRef.current.find(r => r.id === id)
    if (!target || target.inFlight) return
    // Codex点検で検出：この恒久対応より前のバージョンが保存した確認待ちには
    // attempt_id・明細が無いため、再送できない（送信内容自体が分からない）。
    // そのまま実行すると不正な引数でRPCを呼んでしまうため、ここで明確に止める
    if (!target.attemptId || !target.payloads || target.payloads.length === 0) {
      toast.error('この確認待ちは古いバージョンで記録されたため、同じ内容での再送はできません。内容を売上一覧で確認し、「確認済みにする」で解除してから必要であれば改めて入力してください')
      return
    }
    // Codex点検（2回目）で検出：再送専用の別フラグ（このタブだけのUI表示）にすると、
    // 再送が完了する前に、このタブ・別タブの「確認済みにする」で確認待ちを解除できて
    // しまい、その後に再送が実際に成立すると二重登録になる。既存のinFlight（送信応答を
    // 待っている間、全タブで「確認済みにする」等を無効化する仕組み。localStorage・
    // Web Locksで同期済み）へ再送中も切り替えることで、同じ保護にそのまま相乗りする
    // 219節（Codex点検P1対応）：この再送だけの識別子。元の送信が実際には後から完了した
    // 場合でも、その完了処理はこの識別子と自分が開始時点で見ていた値を比較することで
    // 「既に再送へ引き継がれている」と検知し、この再送のinFlightを誤って外さない
    const resendToken = crypto.randomUUID()
    const claimedForResend = await withPendingRangesLock(() => {
      const freshStubs = loadPendingRangeStubs(storeId)
      const idx = freshStubs.findIndex(s => s.id === id)
      if (idx === -1 || freshStubs[idx].inFlight) return false
      const previousToken = freshStubs[idx].inFlightToken
      const nextStubs = freshStubs.map((s, i) => (i === idx ? { ...s, inFlight: true, inFlightToken: resendToken, claimedAt: Date.now() } : s))
      if (!writePendingRangeStubs(nextStubs)) return false
      // 219節（Codex点検3回目・P1対応）：この時点で引き継ぐ元のトークン（元の送信、または
      // それ以前の再送のもの）を「引き継ぎ済み」として記録する。これにより、その完了処理が
      // 後から戻ってきた際、将来この確認待ち自体が削除されていても「引き継がれた」と
      // 正しく判定できる
      markTokenSuperseded(storeId, previousToken)
      reconcileWithStubs(nextStubs, new Set([id]))
      return true
    })
    if (!claimedForResend) {
      toast.error('他の操作と状態が重なったため再送できませんでした。最新の表示を確認してください')
      return
    }
    const { data, error, status } = await supabase.rpc('submit_bulk_sales', {
      p_attempt_id: target.attemptId,
      p_store_id: storeId,
      p_payloads: target.payloads,
    })
    // stubが既に存在しない場合、「確認済みにする」等で無関係に解決済みなら「自分のもの」として
    // 扱い通常どおり進める。一方、この再送の後にさらに別の再送へ引き継がれ、それが既に
    // 削除まで完了していた場合は、219節（Codex点検3回目・P1対応）の記録（markTokenSuperseded）
    // により判別できるため、その場合は「自分のものではない」とする。stubがまだ存在する場合は、
    // 既存のinFlightTokenが自分と異なるかどうかで判断する
    const stillMine = (s: PendingRangeStub | undefined) =>
      s !== undefined ? s.inFlightToken === resendToken : !isTokenSuperseded(storeId, resendToken)
    if (error) {
      // 再送の結果が不明・明確な失敗のいずれでも、inFlightを戻して「確認待ち」の
      // 表示へ戻す（markPendingRangeAmbiguousは通常の送信の通信結果不明時と同じ処理）。
      // ただし、この再送が完了する前に別の操作（理論上は考えにくいが、念のため）が
      // この確認待ちを引き継いでいた場合は、自分の古い完了処理で上書きしない
      const applied = await markPendingRangeAmbiguous(id, { skipOwnFetch: true, guard: stillMine })
      if (!applied) {
        // 219節（Codex点検4回目対応）：この再送（resendToken）はここで「引き継がれた」と
        // 判定して処理を終える＝この記録はもう二度と参照されないため、取り除いておく
        clearSupersededToken(storeId, resendToken)
        return
      }
      const { preview, failed } = await fetchPendingPreview(target.from, target.to)
      updateBulkPendingRanges(prev => prev.map(r => (r.id === id ? { ...r, preview, loading: false, refreshFailed: failed } : r)))
      if (status === 0 || status >= 500) {
        toast.error('再送しても通信結果が確認できませんでした。確認待ちはそのまま残します。しばらく待ってから「同じ内容で送信し直す」をもう一度お試しください')
      } else if (error.message?.includes('attempt_content_mismatch')) {
        toast.error('この送信は既にサーバー側で別の内容として処理済みのため、再送できませんでした。確認待ちはそのまま残しています。内容をご確認のうえ、必要であれば改めて新規入力してください')
      } else {
        toast.error('再送に失敗しました（何も登録されていません）。確認待ちはそのまま残しています')
      }
      return
    }
    // 冪等なRPCのため、ここで新規にINSERTされた場合と、元の送信が既に成立していて
    // その結果がそのまま返った場合のいずれでも、保存件数は必ずこの1回分だけになる
    const released = await releasePendingRange(id, { guard: stillMine })
    if (!released) {
      // 219節（Codex点検4回目対応）：同上（この再送はここで「引き継がれた」と判定して終える）
      clearSupersededToken(storeId, resendToken)
      return
    }
    // Codex点検（6回目。本番配布前の改善）で指摘：この`data`は「今この時点でbulk_attempt_id
    // に紐づくsalesの現在の内容」をRPC側で改めて検索した結果であり、元の送信の直後の確定件数
    // そのものではない。元の登録から今回の再送までの間に、別の管理者がその明細を編集・削除
    // していた場合、`data?.length`は元の登録件数と異なる値（0件を含む）になり得るため、
    // 件数を含む成功通知は「別管理者の編集・削除で何かが起きた」ように誤解されかねない。
    // 再送自体（二重登録しないこと）は保証されているため、件数の表示はやめ、最新の状態を
    // 売上一覧で確認するよう案内する文言に変更する
    toast.success('送信処理が完了しました。最新の登録状況は売上一覧で確認してください。')
    // Codex点検（1回目）で検出：再送が成功した後も、元の送信待ちだった行がbulkRowsに
    // 残ったままだと、通常の「まとめて登録」ボタンを押した際に別のattempt_idで同じ
    // 内容が再度送信され、二重登録になってしまう。handleBulkSubmit成功時と同じ要領で、
    // 今回対象だった行だけをbulkRowsから取り除く（無関係な他の入力は保持する）。
    // Codex点検（2回目）で検出：idだけで一致させて無条件に取り除くと、再送の応答を
    // 待っている間にユーザーがその行へ加えた未送信の編集まで無警告で消えてしまう
    // （行を別の新規入力に使い回した場合も含む）。送信時点のスナップショットと現在の
    // 内容が完全に一致する行だけを「まだ編集されていない」とみなして取り除く
    const submittedSnapshotById = new Map((target.submittedRows ?? []).map(r => [r.id, r]))
    setBulkRows(prevRows => {
      const unchangedSubmittedIds = new Set(
        prevRows.filter(r => {
          const original = submittedSnapshotById.get(r.id)
          return original != null && bulkRowContentEqual(r, original)
        }).map(r => r.id)
      )
      const hasOtherUnsentContent = prevRows.some(r =>
        !unchangedSubmittedIds.has(r.id) && (
          r.amount.trim() || r.castName.trim() || r.notes.trim()
          || r.worked_hours.trim() || r.bonus.trim() || r.deduction.trim()
          || Object.values(r.customItems).some(v => v.trim())
        ))
      if (bulkPendingRangesRef.current.length > 0 || hasOtherUnsentContent) {
        const rest = prevRows.filter(r => !unchangedSubmittedIds.has(r.id))
        return rest.length > 0 ? rest : [emptyBulkRow()]
      }
      return daysInMonthRows()
    })
    const reconciled = await fetchMainSalesRange(filterFrom || monthStart, filterTo || monthEnd)
    if (!reconciled) {
      toast.error('再送は完了しましたが、売上一覧の表示更新に失敗しました。最新の状態を見るにはページを再読み込みしてください')
    }
  }
  const [bulkCastFill, setBulkCastFill] = useState('')
  const [bulkPlatformFill, setBulkPlatformFill] = useState<'manual' | PlatformKey>('manual')
  const [filterCast, setFilterCast] = useState('all')
  const [filterPlatform, setFilterPlatform] = useState('all')
  // 表示中の月をデフォルトの絞り込み期間にする
  const monthStart = `${year}-${String(month).padStart(2, '0')}-01`
  const monthEnd = (() => {
    const lastDay = new Date(year, month, 0).getDate()
    return `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
  })()
  const [filterFrom, setFilterFrom] = useState(monthStart)
  const [filterTo, setFilterTo] = useState(monthEnd)
  const supabase = createClient()

  // サーバーからは表示中の月（monthStart〜monthEnd）分の売上しか渡ってきていないため、
  // 絞り込みの日付範囲がその月の外にはみ出た場合は、その範囲分をサーバーから改めて取得し直す
  // （そうしないと「開始日/終了日」で他の月を指定しても、まだ手元にないデータのため何も出てこない）
  const [salesLoading, setSalesLoading] = useState(false)
  const loadedRangeRef = useRef({ from: monthStart, to: monthEnd })

  // Codex再点検で指摘：絞り込み変更・一括登録後の再取得等でこの関数の呼び出しが重なった場合、
  // 先に投げた古いリクエストが後から解決すると、新しいリクエストの結果を踏み倒して一覧・合計額が
  // 選択中の範囲と食い違う。呼び出しごとに連番を振り、最新の呼び出し以外の結果は画面に反映しない
  const salesRangeRequestSeqRef = useRef(0)

  // count: 'exact'で件数も取得し、PostgRESTの行数上限等で結果が途中で切られていないかを
  // 確認する（Codex点検で指摘：確認せずに置き換えると、件数が多い期間で一括登録・確認済み
  // 処理の直後に一覧が切り詰められ、既存の売上が合計額とともに消えて見える）
  async function fetchMainSalesRange(from: string, to: string): Promise<boolean> {
    const mySeq = ++salesRangeRequestSeqRef.current
    setSalesLoading(true)
    const { data, error, count } = await supabase.from('sales')
      .select('*, cast:users!sales_cast_id_fkey(display_name)', { count: 'exact' })
      .eq('store_id', storeId).gte('date', from).lte('date', to)
      .order('date', { ascending: false })
    if (mySeq !== salesRangeRequestSeqRef.current) return false
    setSalesLoading(false)
    const incomplete = !error && count != null && (data?.length ?? 0) !== count
    if (error || incomplete) { toast.error('売上データの取得に失敗しました'); return false }
    setSales(data ?? [])
    loadedRangeRef.current = { from, to }
    return true
  }

  useEffect(() => {
    const from = filterFrom || monthStart
    const to = filterTo || monthEnd
    if (from === loadedRangeRef.current.from && to === loadedRangeRef.current.to) {
      // 219節（Codex点検P2）：既に読み込み済みの範囲へ戻ってきた場合、ここでは新規リクエストを
      // 発行しないため連番を更新しないと、直前に別範囲へ切り替えて投げた進行中のリクエストが
      // 無効化されないまま残る。そのリクエストが後から解決すると、画面は既にこの範囲に戻って
      // いるにもかかわらず、その別範囲の結果で一覧・合計額を上書きしてしまう。ここでも連番を
      // 進めて、進行中の別リクエストの結果を無効化する（setSalesLoadingも、その別リクエストが
      // trueにしたまま戻ってこない状態を残さないよう、ここでfalseに戻す）
      salesRangeRequestSeqRef.current += 1
      setSalesLoading(false)
      return
    }
    const timer = setTimeout(() => { void fetchMainSalesRange(from, to) }, 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- supabase/storeId/monthStart/monthEndは同一マウント中は不変のためdepsから除外
  }, [filterFrom, filterTo])

  const platformSettings = useMemo(() => parsePlatformSettings(storeSettings?.platform_settings), [storeSettings])
  // 支払通知書のテンプレート設定でボーナス・控除を非表示にしている店舗では、
  // 使わない項目として売上登録フォームからも欄を隠す。項目名を変更している場合はその名称を使う
  const noticeItemConfig = useMemo(() => parseNoticeItemConfig(storeSettings?.notice_item_config), [storeSettings])
  const bonusEntry = noticeItemConfig.find(e => e.key === 'bonus')
  const deductionEntry = noticeItemConfig.find(e => e.key === 'deduction')
  const bonusFieldVisible = bonusEntry?.visible ?? true
  const deductionFieldVisible = deductionEntry?.visible ?? true
  const bonusFieldLabel = bonusEntry?.label || 'ボーナス'
  const deductionFieldLabel = deductionEntry?.label || '控除'
  const autoFetchFx = storeSettings?.usd_jpy_auto_fetch ?? false
  const [liveFxRate, setLiveFxRate] = useState<number | null>(null)

  useEffect(() => {
    if (!autoFetchFx) return
    fetch('https://api.frankfurter.dev/v1/latest?from=USD&to=JPY')
      .then(res => res.ok ? res.json() : Promise.reject())
      .then(data => { if (typeof data?.rates?.JPY === 'number') setLiveFxRate(data.rates.JPY) })
      .catch(() => {})
  }, [autoFetchFx])

  // 自動取得がオンで取得に成功していればその場のレート＋調整額を使い、
  // 失敗時やオフの場合は店舗設定の手動レートにフォールバックする
  const usdJpyRate = autoFetchFx && liveFxRate != null
    ? liveFxRate + (storeSettings?.usd_jpy_adjustment ?? 0)
    : storeSettings?.usd_jpy_rate ?? null

  const castRewardRateById = useMemo(() => {
    const map: Record<string, number> = {}
    for (const c of casts) map[c.id] = Number(c.reward_rate)
    return map
  }, [casts])
  const castPlatformRatesById = useMemo(() => {
    const map: Record<string, ReturnType<typeof parsePlatformRewardRates>> = {}
    for (const c of casts) map[c.id] = parsePlatformRewardRates(c.platform_reward_rates)
    return map
  }, [casts])
  const castDailyRateById = useMemo(() => {
    const map: Record<string, number | string | null> = {}
    for (const c of casts) map[c.id] = c.daily_payment_reward_rate
    return map
  }, [casts])
  const castPlatformDailyRatesById = useMemo(() => {
    const map: Record<string, ReturnType<typeof parsePlatformRewardRates>> = {}
    for (const c of casts) map[c.id] = parsePlatformRewardRates(c.platform_daily_payment_reward_rates)
    return map
  }, [casts])

  // プラットフォーム単位（トークン・ポイント）の追加項目を、店舗の粗売上ベース（報酬率を掛ける前）の
  // 金額に円換算する。円単位の項目はそのまま数値を返す
  function calcSalesAmount(unit: string, rawUnits: string): number {
    const units = parseFloat(rawUnits) || 0
    if (unit === 'jpy') return units
    return calcPlatformAmount(unit as PlatformKey, units, platformSettings[unit as PlatformKey], usdJpyRate, null).jpy
  }

  // 売上合計に使う専用の換算。固定単価モードでも「売上」は常に計算式モードの換算結果を使う
  // （女子給側はcalcSalesAmount/calcItemAmountのまま、実際のモード設定を使い続ける）
  function calcSalesAmountForTotal(unit: string, rawUnits: string): number {
    const units = parseFloat(rawUnits) || 0
    if (unit === 'jpy') return units
    return calcPlatformFormulaAmount(unit as PlatformKey, units, platformSettings[unit as PlatformKey], usdJpyRate)
  }

  // プラットフォーム単位（トークン・ポイント）の追加項目は、換算後の売上額をそのまま使うのではなく、
  // このキャストの報酬率を掛けた女子給ベースの金額にする（通知書には売上ではなく女子給を載せるため）
  // reward_rate_override（この回だけの報酬率上書き）は、is_daily_payment（日払い済みチェック）とは
  // 独立した設定（④節）。空文字のときだけ「上書きなし」とし、"0"（0%上書き）は明確に区別する
  function calcItemAmount(unit: string, rawUnits: string): number {
    if (unit === 'jpy') return calcSalesAmount(unit, rawUnits)
    const rate = effectiveRewardRate(
      {
        platform: unit,
        is_daily_payment: form.is_daily_payment,
        reward_rate_override: form.reward_rate_override !== '' ? parseFloat(form.reward_rate_override) / 100 : null,
      },
      castRewardRateById[form.cast_id] ?? 0,
      castPlatformRatesById[form.cast_id],
      castDailyRateById[form.cast_id],
      castPlatformDailyRatesById[form.cast_id]
    )
    return Math.floor(calcSalesAmount(unit, rawUnits) * rate)
  }

  // 円建ての追加項目で「売上に反映する」がONの場合、入力金額はプラットフォーム換算なしの売上そのものとして扱い、
  // キャスト報酬はそのキャストの基本報酬率（日払い・プラットフォーム別の上書きは考慮しない）を掛けた金額にする。
  // OFFの場合（ボーナス・交通費など）は従来通り入力金額をそのままキャスト報酬に加算する
  function calcJpyItemReward(rawYen: number, castId: string, includedInSales: boolean): number {
    if (!includedInSales) return rawYen
    return Math.floor(rawYen * (castRewardRateById[castId] ?? 0))
  }

  // まとめて登録用: 1件ずつ登録のcalcItemAmountと同じ計算だが、対象キャストをform.cast_idではなく引数で受け取る
  // （まとめて登録の日払い扱いは常にfalseのため、reward_rate_overrideも常にnull）
  function calcBulkItemAmount(cast: { id: string }, unit: string, rawUnits: string): number {
    if (unit === 'jpy') return calcSalesAmount(unit, rawUnits)
    const rate = effectiveRewardRate(
      { platform: unit, is_daily_payment: false, reward_rate_override: null },
      castRewardRateById[cast.id] ?? 0,
      castPlatformRatesById[cast.id],
      castDailyRateById[cast.id],
      castPlatformDailyRatesById[cast.id]
    )
    return Math.floor(calcSalesAmount(unit, rawUnits) * rate)
  }

  const filteredSales = useMemo(() => sales.filter(s =>
    (filterCast === 'all' || s.cast_id === filterCast)
    && (filterPlatform === 'all' || s.platform === filterPlatform)
    && (!filterFrom || s.date >= filterFrom)
    && (!filterTo || s.date <= filterTo)
  ), [sales, filterCast, filterPlatform, filterFrom, filterTo])
  const filtersActive = filterCast !== 'all' || filterPlatform !== 'all' || !!filterFrom || !!filterTo
  const { page, setPage, pageSize, setPageSize, totalPages, paged: pagedSales, totalItems } = usePagination(filteredSales)

  const [rateTemplates, setRateTemplates] = useState<number[]>([])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage はマウント後にしか読めないため
    setRateTemplates(loadRateTemplates(storeId))
  }, [storeId])
  function applyRateTemplate(value: number, target: 'form' | 'bulkDaily') {
    if (target === 'form') setForm(f => ({ ...f, reward_rate_override: String(value) }))
    else { setBulkDailyOverrideMode('set'); setBulkDailyRate(String(value)) }
  }
  function rememberRateTemplate(value: number) {
    setRateTemplates(saveRateTemplate(storeId, value))
  }

  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [dailyDialogOpen, setDailyDialogOpen] = useState(false)
  // 174節：日払い済みへの変更と個別報酬率上書きは独立（④節）のため、「空欄＝解除」という
  // 暗黙の挙動をやめ、3つの操作を明示的に選べるようにする。初期値は「維持」（既存の
  // 個別設定に一切触れない）。「変更」は0%も明示的に指定できる（空欄との違いを保つ）。
  // 「解除」は個別設定を無くし、既定（日払い時レート・通常レート）のルールへ戻す
  const [bulkDailyOverrideMode, setBulkDailyOverrideMode] = useState<'keep' | 'set' | 'clear'>('keep')
  const [bulkDailyRate, setBulkDailyRate] = useState('')
  const [bulkDailyAt, setBulkDailyAt] = useState('')
  const [bulkDailySaving, setBulkDailySaving] = useState(false)

  // 「キャンセル」ボタンはDialogの`open`を直接falseにするため、Dialog側の
  // `onOpenChange`（閉じるボタン・Escape・オーバーレイクリック時のみ呼ばれる）を経由しない。
  // リセット処理を共通化し、キャンセルボタンからも同じリセットを通すことで、選択した
  // 上書きモードが次回のダイアログ表示に持ち越されないようにする（Codex点検で検出）
  function closeDailyDialog() {
    setDailyDialogOpen(false)
    setBulkDailyOverrideMode('keep')
    setBulkDailyRate('')
    setBulkDailyAt('')
  }

  function toggleAllSelected() {
    const allSelected = filteredSales.length > 0 && filteredSales.every(s => selected.has(s.id))
    setSelected(allSelected ? new Set() : new Set(filteredSales.map(s => s.id)))
  }
  function toggleOneSelected(id: string) {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  async function handleBulkDailyChange() {
    const targets = filteredSales.filter(s => selected.has(s.id))
    if (targets.length === 0) { toast.error('対象の売上を選択してください'); return }
    if (bulkDailyOverrideMode === 'set' && bulkDailyRate.trim() === '') {
      toast.error('変更後の報酬率を入力してください（0%も指定できます）')
      return
    }
    const pct = bulkDailyOverrideMode === 'set' ? parseFloat(bulkDailyRate) : null
    if (bulkDailyOverrideMode === 'set' && (pct === null || Number.isNaN(pct) || pct < 0 || pct > 100)) {
      toast.error('報酬率は0〜100の範囲で入力してください')
      return
    }
    const at = bulkDailyAt ? new Date(bulkDailyAt).toISOString() : new Date().toISOString()
    // 「維持」の場合はreward_rate_override自体を更新対象に含めず、既存の個別報酬率
    // （0%・未設定を含む）に一切触れない。「解除」は明示的にnullへ戻す。「変更」は
    // 入力値（0%を含む）をそのまま反映する
    const overridePatch = bulkDailyOverrideMode === 'keep'
      ? {}
      : { reward_rate_override: bulkDailyOverrideMode === 'set' ? (pct as number) / 100 : null }

    setBulkDailySaving(true)
    const results = await Promise.all(targets.map(async s => {
      const { data, error } = await supabase.from('sales')
        .update({
          is_daily_payment: true,
          daily_payment_at: at,
          ...overridePatch,
        })
        .eq('id', s.id)
        .select('id')
      const ok = !error && !!data && data.length > 0
      if (!ok) console.error('[bulk-daily-change] update failed', { id: s.id, error })
      return { id: s.id, ok }
    }))
    setBulkDailySaving(false)

    const succeeded = new Set(results.filter(r => r.ok).map(r => r.id))
    if (succeeded.size > 0) {
      setSales(prev => prev.map(s => succeeded.has(s.id)
        ? { ...s, is_daily_payment: true, daily_payment_at: at, ...overridePatch }
        : s
      ))
    }
    if (bulkDailyOverrideMode === 'set' && pct != null && !Number.isNaN(pct)) rememberRateTemplate(pct)

    const failedCount = targets.length - succeeded.size
    if (failedCount > 0) {
      toast.error(`${succeeded.size}件を日払いに変更しました（${failedCount}件は失敗）`)
    } else {
      toast.success(`${succeeded.size}件を日払いに変更しました`)
      setSelected(new Set())
      closeDailyDialog()
    }
  }

  const [fxDialogOpen, setFxDialogOpen] = useState(false)
  const [fxNewRate, setFxNewRate] = useState('')
  const [fxSaving, setFxSaving] = useState(false)

  // 為替レートが実際に金額計算へ影響する行だけを対象にする
  // （FC2は円建てのため対象外／固定単価モードのプラットフォームも対象外／日払いのレート上書き行はそちらが優先されるため対象外）
  function usesFxRate(platform: string): boolean {
    if (platform === 'manual' || platform === 'fc2') return false
    const config = platformSettings[platform as PlatformKey]
    return (config?.mode ?? 'formula') !== 'fixed'
  }
  const fxTargets = useMemo(
    () => filteredSales.filter(s => selected.has(s.id) && usesFxRate(s.platform) && s.raw_units != null && s.rate_override == null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filteredSales, selected, platformSettings]
  )

  async function handleFxBulkChange() {
    const newRate = parseFloat(fxNewRate)
    if (!newRate || newRate <= 0) { toast.error('為替レートを入力してください'); return }
    if (fxTargets.length === 0) { toast.error('対象の売上がありません'); return }

    setFxSaving(true)
    const results = await Promise.all(fxTargets.map(async s => {
      const platform = s.platform as PlatformKey
      const rawUnits = Number(s.raw_units)
      const before = Number(s.amount)
      const converted = calcPlatformAmount(platform, rawUnits, platformSettings[platform], newRate, null)
      // RLSの条件に一致しない場合、Supabaseはerrorを返さず0件更新のまま成功扱いになることがあるため、
      // 実際に更新された行をselectで確認する（他の保存処理と同じパターン）
      // fxTargetsはusesFxRate()で固定単価モードの行を除外済みのため、常にformulaモードの換算値。
      // 売上（sales_amount）も同じ値でよい
      const { data, error } = await supabase.from('sales')
        .update({ amount: converted.jpy, sales_amount: converted.jpy, usd_amount: converted.usd, fx_rate_snapshot: newRate })
        .eq('id', s.id)
        .select('id')
      const ok = !error && !!data && data.length > 0
      if (!ok) console.error('[fx-bulk-change] update failed', { id: s.id, error, matched: data?.length ?? 0 })
      return { id: s.id, ok, before, after: converted.jpy, errorMessage: error?.message ?? null }
    }))
    setFxSaving(false)

    const succeeded = results.filter(r => r.ok)
    const failed = results.filter(r => !r.ok)
    if (succeeded.length > 0) {
      const amountById = new Map(succeeded.map(r => [r.id, r.after]))
      setSales(prev => prev.map(s => amountById.has(s.id) ? { ...s, amount: amountById.get(s.id)!, sales_amount: amountById.get(s.id)! } : s))
    }
    if (failed.length > 0) {
      const reason = failed[0].errorMessage ?? '更新条件に一致しませんでした（権限設定をご確認ください）'
      toast.error(`${succeeded.length}件更新しました（${failed.length}件は失敗: ${reason}）`)
    } else {
      const changed = succeeded.filter(r => r.before !== r.after)
      if (changed.length === 0) {
        // 更新自体は成功しているが、再計算後の金額が元と一致していた場合（同じレートを入力した等）
        toast.success(`${succeeded.length}件を更新しましたが、金額は変わりませんでした（例: ¥${succeeded[0].before.toLocaleString()} → ¥${succeeded[0].after.toLocaleString()}）`)
      } else {
        const sample = changed[0]
        toast.success(`${succeeded.length}件の為替レートを更新しました（例: ¥${sample.before.toLocaleString()} → ¥${sample.after.toLocaleString()}）`)
      }
      setFxDialogOpen(false)
      setFxNewRate('')
    }
  }

  // 「売上に反映する」設定がオンのテンプレート項目は、その分も売上合計に加算する。
  // itemTemplatesはis_activeで絞り込まれているため使わず、無効化した項目の過去データも含む
  // includedInSalesLabelsPropを使う（他画面（支払通知書・ダッシュボード）と集計を揃えるため）
  const includedInSalesLabels = useMemo(
    () => new Set(includedInSalesLabelsProp),
    [includedInSalesLabelsProp]
  )
  const monthlyTotal = useMemo(() => filteredSales.reduce((sum, s) =>
    sum + salesAmountOf(s) + includedInSalesTotal(s.custom_items, includedInSalesLabels), 0
  ), [filteredSales, includedInSalesLabels])
  const monthlyRewardTotal = useMemo(() => filteredSales.reduce((sum, s) => {
    const rate = effectiveRewardRate(s, castRewardRateById[s.cast_id] ?? 0, castPlatformRatesById[s.cast_id], castDailyRateById[s.cast_id], castPlatformDailyRatesById[s.cast_id])
    return sum + Math.floor(Number(s.amount) * rate) + Number(s.bonus) - Number(s.deduction) + customItemsTotal(s.custom_items)
  }, 0), [filteredSales, castRewardRateById, castPlatformRatesById, castDailyRateById, castPlatformDailyRatesById])

  const prev = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 }
  const next = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 }

  const preview = useMemo(() => {
    if (form.platform === 'manual') return null
    const rawUnits = parseFloat(form.raw_units) || 0
    const override = form.is_daily_payment && form.rate_override ? parseFloat(form.rate_override) : null
    return calcPlatformAmount(form.platform, rawUnits, platformSettings[form.platform], usdJpyRate, override)
  }, [form.platform, form.raw_units, form.is_daily_payment, form.rate_override, platformSettings, usdJpyRate])

  // 売上プレビュー: 固定単価モードでも売上は常に計算式モードの換算結果を見せる（handleSaveのsalesAmountと同じロジック）
  const previewSalesAmount = useMemo(() => {
    if (form.platform === 'manual') return null
    const hasRateOverride = form.is_daily_payment && !!form.rate_override
    if (hasRateOverride) return preview?.jpy ?? 0
    const rawUnits = parseFloat(form.raw_units) || 0
    return calcPlatformFormulaAmount(form.platform, rawUnits, platformSettings[form.platform], usdJpyRate)
  }, [form.platform, form.raw_units, form.is_daily_payment, form.rate_override, platformSettings, usdJpyRate, preview])

  // 「売上に反映する」設定がオンの追加項目は、プレビューの売上額にもその場で加算して見せる
  const formIncludedSalesTotal = useMemo(() => form.custom_items.reduce((sum, item) => {
    if (!includedInSalesLabels.has(item.label)) return sum
    return sum + (item.unit === 'jpy' ? (parseFloat(item.amount) || 0) : calcSalesAmountForTotal(item.unit, item.rawUnits))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- calcSalesAmountForTotalはplatformSettings/usdJpyRateに依存する関数のため、それらをdepsに含める
  }, 0), [form.custom_items, includedInSalesLabels, platformSettings, usdJpyRate])

  // テンプレート登録済みの追加項目を、値未入力の状態でデフォルト項目としてあらかじめ並べておく
  function defaultCustomItemsFromTemplates() {
    return itemTemplates.map(t => ({ templateId: t.id, label: t.label, unit: t.unit, rawUnits: '', amount: '' }))
  }

  function openCreate() {
    if (bulkPendingRanges.length > 0) {
      // 前回の送信結果が未確認のまま再度「追加」を押した場合、ここでbulkRowsをリセット
      // すると、確認のために一度ダイアログを閉じただけで入力内容を失う。確認待ちが残っている
      // 間は一括登録の状態（入力内容・確認待ち一覧）をそのまま維持する
      setMode('bulk')
      setDialogOpen(true)
      return
    }
    setForm({ ...emptyForm, custom_items: defaultCustomItemsFromTemplates() })
    setCastOptionKey('')
    setEditing(null)
    setMode('single')
    setBulkRows(daysInMonthRows())
    setDialogOpen(true)
  }

  function applyCastToAllRows() {
    if (bulkSaving) return
    const cast = casts.find(c => c.id === bulkCastFill)
    if (!cast) return
    setBulkRows(rows => rows.map(r => ({ ...r, castName: cast.display_name ?? '' })))
  }

  function applyPlatformToAllRows() {
    if (bulkSaving) return
    setBulkRows(rows => rows.map(r => ({ ...r, platform: bulkPlatformFill })))
  }

  function startEdit(sale: Sale) {
    setEditing(sale)
    setCastOptionKey(sale.cast_id)
    // 既存の追加項目のうち、テンプレートと項目名が一致するものはそのテンプレートのデフォルト欄に値を復元し、
    // 一致しないもの（テンプレート削除後や自由入力分）はその他の項目として残す
    const existingItems = (Array.isArray(sale.custom_items) ? sale.custom_items as { label: string; amount: number; unit?: string; rawUnits?: string; salesAmount?: number }[] : [])
    const usedLabels = new Set<string>()
    const templateItems = itemTemplates.map(t => {
      const match = existingItems.find(i => i.label === t.label)
      if (match) usedLabels.add(match.label)
      // 円建て項目のamountは「売上に反映する」ONだと報酬率適用後の金額になるため、
      // 編集フォームには入力時の生の金額（常に生の値のsalesAmount）を復元する。
      // ??ではなく||を使うのは、この機能追加前に保存された行はsalesAmountが常に0のまま保存されており、
      // ??だと0を正当な値として扱ってしまい入力欄が空扱いになる（保存すると項目自体が消える）ため
      const restoredAmount = match
        ? (match.unit === 'jpy' || t.unit === 'jpy' ? String(match.salesAmount || match.amount) : String(match.amount))
        : ''
      return { templateId: t.id, label: t.label, unit: t.unit, rawUnits: match?.rawUnits ?? '', amount: restoredAmount }
    })
    // テンプレート削除後の項目（extraItems）は、UIで編集できるのがamount欄のみであり
    // rawUnitsを編集できない。そのため保存時に「編集していない項目」までunit/rawUnitsから
    // 再計算すると、数量が未保存の項目は無言で消え、数量がある項目でも現在の報酬率で
    // 過去の金額が再計算されてしまう（Codex点検・201節で検出）。origAmount/origSalesAmountに
    // 保存時点の値を保持しておき、保存時にamount欄が編集されていなければそのまま復元する
    const extraItems = existingItems.filter(i => !usedLabels.has(i.label))
      .map(i => ({
        templateId: '', label: i.label, unit: i.unit ?? 'jpy', rawUnits: i.rawUnits ?? '', amount: String(i.amount),
        origAmount: i.amount, origSalesAmount: i.salesAmount ?? i.amount,
      }))
    setForm({
      cast_id: sale.cast_id,
      date: sale.date,
      platform: (sale.platform as 'manual' | PlatformKey) ?? 'manual',
      amount: String(sale.amount),
      raw_units: sale.raw_units != null ? String(sale.raw_units) : '',
      custom_items: [...templateItems, ...extraItems],
      is_daily_payment: sale.is_daily_payment,
      rate_override: sale.rate_override != null ? String(sale.rate_override) : '',
      reward_rate_override: sale.reward_rate_override != null ? String(Number(sale.reward_rate_override) * 100) : '',
      daily_payment_at: sale.daily_payment_at ? toDatetimeLocal(sale.daily_payment_at) : '',
      notes: sale.notes ?? '',
      worked_hours: sale.worked_hours != null ? String(sale.worked_hours) : '',
      bonus: Number(sale.bonus) ? String(sale.bonus) : '',
      deduction: Number(sale.deduction) ? String(sale.deduction) : '',
    })
    setMode('single')
    setDialogOpen(true)
  }

  async function handleSave() {
    if (!form.cast_id) { toast.error('キャストは必須です'); return }
    if (form.platform === 'manual' && !form.amount) { toast.error('金額は必須です'); return }
    if (form.platform !== 'manual' && !form.raw_units) { toast.error('数量は必須です'); return }
    // Codex点検（④節の分離作業中に検出）：input要素のmin/max属性は見た目のヒントに過ぎず、
    // 直接値を書き込む・貼り付ける等で範囲外の値を入力してもhandleSave側では防げなかった。
    // 一括日払い変更ダイアログと同じ0〜100の範囲検証をここにも入れる
    if (form.reward_rate_override !== '') {
      const overridePctCheck = parseFloat(form.reward_rate_override)
      if (Number.isNaN(overridePctCheck) || overridePctCheck < 0 || overridePctCheck > 100) {
        toast.error('報酬率の上書きは0〜100の範囲で入力してください')
        return
      }
    }

    const isPlatform = form.platform !== 'manual'
    const amount = isPlatform ? (preview?.jpy ?? 0) : parseInt(form.amount)
    // 日払いのレート上書きがある行は上書き後の金額をそのまま売上としても扱う。
    // それ以外のプラットフォーム行は、固定単価モードでも売上は常に計算式モードの換算結果を使う
    const hasRateOverride = form.is_daily_payment && isPlatform && !!form.rate_override
    const salesAmount = form.platform !== 'manual' && !hasRateOverride
      ? calcPlatformFormulaAmount(form.platform, parseFloat(form.raw_units) || 0, platformSettings[form.platform], usdJpyRate)
      : amount

    const payload = {
      cast_id: form.cast_id,
      date: form.date,
      platform: form.platform,
      amount,
      sales_amount: salesAmount,
      raw_units: isPlatform ? parseFloat(form.raw_units) : null,
      usd_amount: isPlatform ? preview?.usd ?? null : null,
      fx_rate_snapshot: isPlatform ? usdJpyRate : null,
      is_daily_payment: form.is_daily_payment,
      rate_override: form.is_daily_payment && isPlatform && form.rate_override ? parseFloat(form.rate_override) : null,
      // reward_rate_override（この回だけの報酬率上書き）は、is_daily_payment（日払い済みチェック）とは
      // 独立（④節）。日払い済みでなくても、この売上1件だけ報酬率を上書きできる
      reward_rate_override: form.reward_rate_override !== '' ? parseFloat(form.reward_rate_override) / 100 : null,
      // 日時が未入力なら「不明」として null のままにする（チェック時に自動入力されるため、
      // 空欄になるのは移行前の既存行を編集した場合のみ。これを現在時刻で埋めてしまうと
      // チェックと無関係な編集のたびに日時が上書きされてしまう）
      daily_payment_at: form.is_daily_payment && form.daily_payment_at
        ? new Date(form.daily_payment_at).toISOString()
        : null,
      notes: form.notes || null,
      worked_hours: form.worked_hours ? parseFloat(form.worked_hours) : null,
      bonus: form.bonus ? parseInt(form.bonus) : 0,
      deduction: form.deduction ? parseInt(form.deduction) : 0,
      // unit/rawUnitsも保存しておくことで、編集時に円換算前の入力値をそのまま復元できるようにする。
      // salesAmountは報酬率を掛ける前の売上ベースの金額（「売上に反映する」設定の項目を売上合計に足す際に使う）
      // Codex点検（④節の分離作業中に検出）：デフォルト項目を「未入力のまま保存しない」ための除外を、
      // 計算後のamount（報酬率を掛けた後の金額）が0かどうかで判定すると、報酬率上書きを0%にした
      // プラットフォーム単位の項目（rawUnitsは実際に入力されている）までamount===0になり除外されて
      // しまい、売上額（salesAmount）まで含めて丸ごと消える。まとめて登録側（calcBulkItemAmount呼び出し
      // 部分）は元から入力の有無（rawUnits.trim()）で判定しており、同じ基準に揃える
      // テンプレート削除後の項目（templateId===''、origAmountを持つ）は、UIでamount欄しか
      // 編集できないため、未入力判定の除外フィルタ（templateId!==''の既定項目専用。未記入の
      // テンプレート行を保存しないためのもの）の対象外とし、他欄だけを編集した場合は
      // origAmount/origSalesAmount/rawUnitsをそのまま保持する（現在の報酬率での再計算・
      // 欠けた数量の推定はしない。201節のCodex指摘対応）。amount欄を実際に編集した場合のみ、
      // 入力値をamount・salesAmountの両方に反映する（単位・数量に基づく再計算はしない。
      // この編集時の他の金額項目への影響は既存仕様から確定できないため、今回は暫定の
      // 挙動として記録し、利用者の判断待ちとする）
      custom_items: form.custom_items
        .filter(i => i.label.trim() !== '')
        .filter(i => i.templateId !== '' ? (i.unit === 'jpy' ? i.amount : i.rawUnits).trim() !== '' : true)
        .map(i => {
          if (i.templateId === '' && i.origAmount !== undefined) {
            const edited = i.amount !== String(i.origAmount)
            if (!edited) {
              return { label: i.label.trim(), unit: i.unit, rawUnits: i.rawUnits, amount: i.origAmount, salesAmount: i.origSalesAmount ?? i.origAmount }
            }
            // amount（キャスト報酬）とsalesAmount（売上集計の基準額）は別の意味を持つため、
            // amount欄の編集（報酬の訂正）だけでsalesAmountまで同じ値に書き換えると、
            // 売上集計（通知書合計・売上レポート）が意図せず変わってしまう（Codex点検・
            // 201節で検出）。salesAmountは編集対象外のまま保存済みの値を保持する
            const editedAmount = parseInt(i.amount) || 0
            return { label: i.label.trim(), unit: i.unit, rawUnits: i.rawUnits, amount: editedAmount, salesAmount: i.origSalesAmount ?? editedAmount }
          }
          return {
            label: i.label.trim(), unit: i.unit, rawUnits: i.rawUnits,
            amount: i.unit === 'jpy'
              ? calcJpyItemReward(parseFloat(i.amount) || 0, form.cast_id, includedInSalesLabels.has(i.label.trim()))
              : calcItemAmount(i.unit, i.rawUnits),
            salesAmount: i.unit === 'jpy' ? (parseFloat(i.amount) || 0) : calcSalesAmountForTotal(i.unit, i.rawUnits),
          }
        }),
      store_id: storeId,
      created_by: userId,
    }

    if (form.reward_rate_override !== '') {
      const pct = parseFloat(form.reward_rate_override)
      if (!Number.isNaN(pct)) rememberRateTemplate(pct)
    }

    if (editing) {
      const { data, error } = await supabase.from('sales').update(payload).eq('id', editing.id).select('id')
      if (error || !data || data.length === 0) { toast.error('更新に失敗しました'); return }
      const cast = casts.find(c => c.id === form.cast_id)
      setSales(sales.map(s => s.id === editing.id ? { ...s, ...payload, cast: cast ? { display_name: cast.display_name } : null } : s))
      setEditing(null)
      toast.success('売上を更新しました')
    } else {
      const { data, error } = await supabase.from('sales').insert(payload).select('*, cast:users!sales_cast_id_fkey(display_name)').single()
      if (error) { toast.error('登録に失敗しました'); return }
      setSales([data, ...sales])
      toast.success('売上を登録しました')
    }
    setForm(emptyForm)
    setDialogOpen(false)
  }

  async function handleDelete(id: string) {
    if (!confirm('削除しますか？')) return
    const { error } = await supabase.from('sales').delete().eq('id', id)
    if (error) { toast.error('削除に失敗しました'); return }
    setSales(sales.filter(s => s.id !== id))
    toast.success('削除しました')
  }

  // 貼り付け・入力欄の列の並び（可視の表と同じ順序）。ボーナス・控除欄は店舗設定で非表示の場合は含めない
  const pasteColumns = useMemo(() => [
    'date', 'castName', 'amount',
    ...itemTemplates.map(t => `item:${t.id}`),
    'worked_hours',
    ...(bonusFieldVisible ? ['bonus'] : []),
    ...(deductionFieldVisible ? ['deduction'] : []),
    'notes',
  ], [itemTemplates, bonusFieldVisible, deductionFieldVisible])
  function pasteColIndex(key: string): number {
    return pasteColumns.indexOf(key)
  }

  function applyFieldValue(row: BulkRow, col: string, value: string): BulkRow {
    if (col.startsWith('item:')) {
      return { ...row, customItems: { ...row.customItems, [col.slice(5)]: value } }
    }
    switch (col as BulkFixedColumn) {
      case 'date': return { ...row, date: value }
      case 'castName': return { ...row, castName: value }
      case 'platform': return { ...row, platform: value as 'manual' | PlatformKey }
      case 'amount': return { ...row, amount: value }
      case 'worked_hours': return { ...row, worked_hours: value }
      case 'bonus': return { ...row, bonus: value }
      case 'deduction': return { ...row, deduction: value }
      case 'notes': return { ...row, notes: value }
      default: return row
    }
  }

  function updateBulkCell(rowId: string, col: BulkFixedColumn | `item:${string}`, value: string) {
    // 190節Codex点検（残存P2対応）：送信応答を待っている間（bulkSaving）は編集を一時停止する。
    // 送信するINSERTの内容（nonEmptyRows・payloads）は送信開始時点のbulkRowsから既に
    // 確定しているため、この一時停止が無いと「どの行の、どの内容が保存されたか」を応答後に
    // bulkRowsから判定する処理（submittedIds・hasOtherUnsentContentの計算）が、待機中に
    // 行われた編集（別行への入力・同じ行への追記）を反映してしまい、未送信の入力が消える、
    // または実際には送信していない内容が「保存済み」として扱われる恐れがある
    if (bulkSaving) return
    setBulkRows(rows => rows.map(r => r.id === rowId ? applyFieldValue(r, col, value) : r))
  }

  function addBulkRow() {
    if (bulkSaving) return
    setBulkRows(rows => [...rows, emptyBulkRow(rows.at(-1)?.date)])
  }

  function removeBulkRow(rowId: string) {
    if (bulkSaving) return
    setBulkRows(rows => rows.filter(r => r.id !== rowId))
  }

  // スプレッドシートからタブ区切り・改行区切りで貼り付けた内容を、貼り付け開始セルを起点にグリッドへ展開する
  function handleBulkPaste(e: React.ClipboardEvent<HTMLInputElement>, rowIndex: number, colIndex: number) {
    const text = e.clipboardData.getData('text')
    if (!text.includes('\t') && !text.includes('\n')) return
    e.preventDefault()
    if (bulkSaving) return
    const lines = text.replace(/\r/g, '').split('\n')
    while (lines.length > 0 && lines.at(-1) === '') lines.pop()
    const grid = lines.map(line => line.split('\t'))

    setBulkRows(rows => {
      const next = [...rows]
      grid.forEach((cols, i) => {
        const targetIndex = rowIndex + i
        while (next.length <= targetIndex) next.push(emptyBulkRow())
        let row = next[targetIndex]
        cols.forEach((val, j) => {
          const col = pasteColumns[colIndex + j]
          if (col) row = applyFieldValue(row, col, val.trim())
        })
        next[targetIndex] = row
      })
      return next
    })
  }

  // 確認の結果「既に保存済みなので再送しない」と判断した場合に、再送や再読み込みなしで
  // 通常の入力状態へ戻すための明示的な終了操作（Codex点検で検出：これが無いと、全行を
  // 空にして送信すると「入力された行がありません」で止まるだけで、再送するか画面を
  // 再読み込みするかの二択しかなかった）
  async function dismissAmbiguousBulk() {
    if (bulkSaving || salesLoading) return
    // Codex点検（5回目）で指摘：確認待ちが残っている状態で「入力内容を破棄」しても、
    // 実際には元の送信がサーバー側で保存されていた場合、本体の売上一覧・合計額には
    // 反映されないまま（確認待ちの解決・再読み込みまで）になってしまう。確認待ちが残って
    // いる間は、閉じる前に表示中の範囲を再取得する（破棄自体は確認待ちのtrackingを消さない。
    // 再取得に失敗しても、入力内容の破棄は進める＝確認待ちはまだ残っているため、その状態が
    // 消えてしまうわけではなく、後で「再確認する」からやり直せる）
    if (bulkPendingRangesRef.current.length > 0) {
      const reconciled = await fetchMainSalesRange(filterFrom || monthStart, filterTo || monthEnd)
      if (!reconciled) {
        toast.error('売上一覧の表示更新に失敗しました。最新の状態を見るにはページを再読み込みしてください')
      }
    }
    setBulkRows(daysInMonthRows())
    setDialogOpen(false)
  }

  async function handleBulkSubmit() {
    // dateは常にデフォルト値が入っており、キャスト名も一括設定で全行に入りうるため、
    // 金額が実際に入力されている行だけを登録対象にする（キャストだけ入っていて金額が空の行はスルー）
    const nonEmptyRows = bulkRows.filter(r => r.amount.trim())
    if (nonEmptyRows.length === 0) { toast.error('入力された行がありません'); return }

    // P1修正：対象期間が確認待ち（bulkPendingRanges）のいずれかと重なる場合は、通信する
    // 前の時点でブロックする（再送できる経路自体を閉じる。防御的二重チェックとしてボタンの
    // disabled条件にも同じ判定を入れている）
    const affectedDates = [...new Set(nonEmptyRows.map(r => r.date))].sort()
    const rangeFrom = affectedDates[0]
    const rangeTo = affectedDates.at(-1)
    const overlapping = findOverlappingPendingRange(affectedDates, bulkPendingRanges)
    if (overlapping) {
      toast.error(`${format(new Date(overlapping.from), 'M/d', { locale: ja })}〜${format(new Date(overlapping.to), 'M/d', { locale: ja })}の期間は、前回の送信結果がまだ確認待ちです。内容を確認し「確認済みにする」を押してから、改めて送信してください`)
      return
    }

    const payloads: SaleInsert[] = []
    const errorRows: number[] = []

    nonEmptyRows.forEach((row, idx) => {
      const cast = casts.find(c => castOptions.some(o => o.castId === c.id && o.label.trim() === row.castName.trim()))
      const amountVal = parseFloat(row.amount)
      if (!cast || !row.date || row.amount === '' || Number.isNaN(amountVal)) { errorRows.push(idx + 1); return }
      const rowPlatform = row.platform
      const isPlatform = rowPlatform !== 'manual'
      const converted = rowPlatform !== 'manual' ? calcPlatformAmount(rowPlatform, amountVal, platformSettings[rowPlatform], usdJpyRate, null) : null
      // まとめて登録は日払いレート上書きの概念がないため、固定単価モードでも売上は常に計算式モードで換算する
      const salesAmount = isPlatform ? calcPlatformFormulaAmount(rowPlatform, amountVal, platformSettings[rowPlatform], usdJpyRate) : Math.round(amountVal)
      // 1件ずつ登録と同様、テンプレート項目に入力があれば追加項目として保存する
      // （unit/rawUnitsも保存し、編集時に円換算前の入力値をそのまま復元できるようにする。
      // salesAmountは報酬率を掛ける前の売上ベースの金額）
      const customItemsPayload = itemTemplates
        .map(t => {
          const rawUnits = row.customItems[t.id] ?? ''
          if (!rawUnits.trim()) return null
          const amount = t.unit === 'jpy'
            ? calcJpyItemReward(parseFloat(rawUnits) || 0, cast.id, includedInSalesLabels.has(t.label))
            : calcBulkItemAmount(cast, t.unit, rawUnits)
          return { label: t.label, unit: t.unit, rawUnits, amount, salesAmount: calcSalesAmountForTotal(t.unit, rawUnits) }
        })
        .filter((i): i is NonNullable<typeof i> => i !== null && i.amount !== 0)
      payloads.push({
        cast_id: cast.id, date: row.date, platform: row.platform,
        amount: isPlatform ? (converted?.jpy ?? 0) : Math.round(amountVal),
        sales_amount: salesAmount,
        raw_units: isPlatform ? amountVal : null,
        usd_amount: isPlatform ? converted?.usd ?? null : null,
        fx_rate_snapshot: isPlatform ? usdJpyRate : null,
        is_daily_payment: false, rate_override: null, reward_rate_override: null,
        notes: row.notes || null,
        worked_hours: row.worked_hours ? parseFloat(row.worked_hours) : null,
        bonus: bonusFieldVisible && row.bonus ? parseInt(row.bonus) : 0,
        deduction: deductionFieldVisible && row.deduction ? parseInt(row.deduction) : 0,
        custom_items: customItemsPayload,
        store_id: storeId, created_by: userId,
      })
    })

    if (errorRows.length > 0) {
      toast.error(`${errorRows.length}行に不備があります（${errorRows.join('、')}行目）。キャスト名・日付・金額を確認してください`)
      return
    }

    setBulkSaving(true)
    // この一括登録は1回のINSERTで全行をまとめて送るため、Postgres側では全行が1つの
    // トランザクションとして扱われる（一部の行だけ成功することはない）。そのため区別すべきなのは
    // 「行ごとの成否」ではなく、「はっきり失敗（何も保存されていない）」と「通信結果が不明
    // （サーバー側では保存が完了していた可能性がある）」の2つ。
    //
    // 注意：supabase-js（postgrest-js）は既定でshouldThrowOnError=falseのため、fetch自体が
    // 例外を投げた場合（DNS失敗・接続断等）も内部でcatchされ、`status: 0`の「解決された
    // エラー」として返る（例外は投げない。postgrest-js側の仕様）。そのため「例外が飛んだ
    // かどうか」では区別できない。サーバーが実際にリクエストを処理して応答した場合は
    // 本物のHTTPステータス（200番台・400番台等）が入るが、fetch自体が失敗した場合は
    // status === 0 になる（postgrest-jsのPostgrestBuilder.ts参照）。
    //
    // さらに、statusが0でなくても、Vercel・Supabase間のゲートウェイがタイムアウトして
    // 502/503/504を返すケースがあり、この場合はPostgREST自体がINSERTを既に確定させた後に
    // 応答だけが失われている可能性がある（status不問で「失敗」と断定するのは危険）。そのため、
    // 本当に「サーバー（PostgREST）が要求を処理した上で拒否した」と言えるのは4xx系のときだけと
    // し、status === 0（通信不能）とstatus >= 500（ゲートウェイ等の中継失敗）はどちらも
    // 「通信結果不明（保存されているかもしれない）」として同じ扱いにする。
    //
    // Codex点検（6回目）で指摘：応答を待っている間にページ遷移・再読み込みされると、応答が
    // まだ無いためlocalStorageには何も書かれておらず、サーバー側で実際に処理が完了していた
    // 場合でも新しいページには確認待ちの記録が無く、無警告で同じ内容を再送できてしまう。
    // そのため、応答を待つ前（送信を開始する時点）で一旦「確認待ち」として記録し、結果が
    // はっきりしたら（成功・4xx＝明確な失敗のいずれも）その記録を外す。通信結果不明のときだけ
    // 記録を残し続ける。
    // 190節Codex点検（残存P2対応）：この「確認待ちとして記録できるか」の判定と記録自体を
    // claimPendingRange内でロックして行うことで、同一ブラウザの別タブが同じ対象期間へ
    // ほぼ同時に送信しても、実際のINSERTは一方だけになる（他方はinsertを呼ぶ前に拒否される）
    const claimed = await claimPendingRange(affectedDates, rangeFrom!, rangeTo!, payloads, nonEmptyRows)
    if (!claimed.ok) {
      setBulkSaving(false)
      if (claimed.reason === 'overlap') {
        toast.error(`${format(new Date(claimed.overlap.from), 'M/d', { locale: ja })}〜${format(new Date(claimed.overlap.to), 'M/d', { locale: ja })}の期間は、前回の送信結果がまだ確認待ちです。内容を確認し「確認済みにする」を押してから、改めて送信してください`)
      } else if (claimed.reason === 'lock-unavailable') {
        // 192節で検出：このブラウザ・環境ではタブ間の相互排他（Web Locks API）が使えないため、
        // 別タブからの同時送信を検出できない。保護できない状態のまま送信してしまうことになるため、
        // 送信せず止める
        toast.error('このブラウザでは複数タブからの同時送信を防ぐ機能（Web Locks）が使えないため、安全に送信できません。他のタブを閉じてから最新のブラウザで改めてお試しください')
      } else if (claimed.reason === 'attempt-id-unavailable') {
        // §214の恒久対応：送信試行ID（attempt_id）を発行できない環境では、同じ内容の再送を
        // 1回だけに保つ仕組みが働かないため、送信せず止める
        toast.error('このブラウザでは送信を一意に識別する機能が使えないため、安全に送信できません。最新のブラウザで改めてお試しください')
      } else {
        // 190節Codex点検（残存P2対応）：確認待ちの記録自体が保存できない（localStorageが
        // 使えない）場合、保護の仕組みが働かないまま送信してしまうことになるため、送信せず止める
        toast.error('確認待ちを記録できなかったため、安全に送信できません。ブラウザのプライベートモードやストレージの空き容量をご確認のうえ、再度お試しください')
      }
      return
    }
    const tentativeRange = claimed.range
    // 219節（Codex点検6回目対応）：claimPendingRangeが成功した時点で、この送信試行が
    // bulkSavingの現在の保持者になる（この直前まではbulkSaving=falseだったはずで、
    // 既存のボタンのdisabled判定により、他の送信試行がbulkSavingを保持している間に
    // 新たにこの関数が呼ばれることはない）
    activeBulkSubmissionTokenRef.current = tentativeRange.inFlightToken
    // §214の恒久対応：直接INSERTする代わりに、attempt_idを渡すsubmit_bulk_sales RPCを呼ぶ。
    // 同じattempt_idでの再送は、サーバー側で新規INSERTを行わず既存の結果を返す（冪等）ため、
    // 元の送信が遅れて成立していた場合でも、この呼び出しが二重にINSERTすることはない
    const { data, error, status } = await supabase.rpc('submit_bulk_sales', {
      // claimPendingRangeが新規に発行した直後のrangeのため、attemptIdは必ず設定されている
      // （PendingRange.attemptIdが省略可能なのは、恒久対応より前に保存された確認待ちを
      // 読み込んだ場合のみ）
      p_attempt_id: tentativeRange.attemptId!,
      p_store_id: storeId,
      p_payloads: payloads,
    })
    // 190節Codex点検（残存P2対応）：ここでbulkSavingをfalseにすると、以降のreleasePendingRange
    // （Web Lockの空き待ちで遅延する可能性がある）の間に編集が再開でき、その編集後のbulkRowsを
    // 基点にsubmittedIds・hasOtherUnsentContentを判定してしまう（Fix 1の一時停止が骨抜きになる）。
    // bulkRowsに関する判定・反映がすべて終わるまでbulkSavingをtrueのまま保持し、各分岐の
    // 安全な地点（bulkRowsを読む・書く処理が終わった後）でfalseにする
    // 219節（Codex点検P1対応）：管理者が「応答なしのため確認対象にする」を、この送信が
    // 実際にはまだサーバー処理中のうちに押し、続けて「同じ内容で送信し直す」を押した場合、
    // 元の送信（この呼び出し）が後から完了した際に無条件でinFlightを操作すると、再送が
    // 引き継いだ保護を誤って外してしまう。自分が開始した時点のinFlightTokenがまだ最新か
    // どうかをロックの中で確認し、既に引き継がれていた場合は確認待ちの状態を一切変更しない
    // （再送側の完了処理が最終的な状態を決める）
    // stubが既に存在しない場合、「確認済みにする」等で無関係に解決済みなら「自分のもの」として
    // 扱い通常どおり進める。一方、再送へ引き継がれ、その再送が既に削除まで完了していた場合は、
    // 219節（Codex点検3回目・P1対応）の記録（markTokenSuperseded）により判別できるため、
    // その場合は「自分のものではない」とする（Codex点検3回目で検出：ここを従来どおり
    // 「stubが無ければ自分のもの」としてしまうと、再送が成功して確認待ちを削除した後に
    // 元の送信が遅れて成功し、この完了処理がもう一度成功後の後処理（bulkRowsの書き換え）を
    // 行ってしまい、再送後にユーザーが入力した新しい内容を無警告で消しうる）。stubがまだ
    // 存在する場合は、既存のinFlightTokenが自分と異なるかどうかで判断する
    const stillMine = (s: PendingRangeStub | undefined) =>
      s !== undefined ? s.inFlightToken === tentativeRange.inFlightToken : !isTokenSuperseded(storeId, tentativeRange.inFlightToken)
    if (error && (status === 0 || status >= 500)) {
      // 進行中（inFlight）から確認待ちへ切り替える。これより前は、他タブから見ても
      // 「進行中」のまま（Codex点検・残存P1対応）
      const applied = await markPendingRangeAmbiguous(tentativeRange.id, { skipOwnFetch: true, guard: stillMine })
      releaseBulkSavingIfActive(tentativeRange.inFlightToken)
      if (!applied) {
        // 219節（Codex点検4回目対応）：この送信（元の送信）はここで「引き継がれた」と
        // 判定して処理を終える＝この記録はもう二度と参照されないため、取り除いておく
        clearSupersededToken(storeId, tentativeRange.inFlightToken)
        return
      }
      const { preview, failed } = await fetchPendingPreview(rangeFrom!, rangeTo!)
      updateBulkPendingRanges(prev => prev.map(r => (r.id === tentativeRange.id ? { ...r, preview, loading: false, refreshFailed: failed } : r)))
      toast.error('通信結果が確認できませんでした。保存されている可能性があるため、自動では再送しません。下の「確認待ちの期間」の注意事項を必ず確認してください（入力内容は保持しています）')
      return
    }
    // 結果がはっきりした（成功・明確な失敗のいずれか）ため、送信開始時に仮登録した
    // 確認待ちは外す（既に再送へ引き継がれていた場合は何もしない。その再送自身の完了処理が
    // 最終的な状態・bulkRowsの後始末を行う）
    const released = await releasePendingRange(tentativeRange.id, { guard: stillMine })
    if (!released) {
      releaseBulkSavingIfActive(tentativeRange.inFlightToken)
      // 219節（Codex点検4回目対応）：同上（この送信はここで「引き継がれた」と判定して終える）
      clearSupersededToken(storeId, tentativeRange.inFlightToken)
      return
    }
    if (error) {
      releaseBulkSavingIfActive(tentativeRange.inFlightToken)
      // 通信自体は確立しサーバーが処理した上での拒否（4xx）であり、事前チェックにより
      // 既存の確認待ちとは重ならない送信のため、「今回の送信」は何も保存されていないと言える
      toast.error('一括登録に失敗しました（何も保存されていません）。内容を確認してから再度お試しください（入力内容は保持しています）')
      return
    }
    toast.success(`${data?.length ?? 0}件の売上を登録しました`)
    // Codex点検（3・6回目）で指摘：他に確認待ちが残っている、または他に未送信の入力内容が
    // 残っている状態で今回の送信が成功した場合、テーブル全体をdaysInMonthRows()でリセット
    // すると、それらの入力内容まで一緒に消えてしまう。pending件数という時点依存の値だけで
    // 判定すると、応答待ちの間に他の確認待ちが解決された場合に取りこぼすため、現在の
    // テーブルに今回送信していない内容が残っているかどうかも併せて確認する。
    // 190節Codex点検（残存P2対応）：amount・castName・notesの3項目だけでは、稼働時間・
    // ボーナス・控除・追加項目だけが入力された行を「空」と誤認し、テーブルリセット時に
    // その入力を消してしまう。送信対象になり得るすべての入力欄を確認する
    // 219節（Codex点検5回目で指摘）：管理者が「応答なしのため確認対象にする」を押すと
    // bulkSaving（219節P2対応）が解除され、この送信（await中）の結果を待つ間にも行の
    // 編集・新規入力ができてしまう。この関数（ここまでの処理はこの関数が呼ばれた時点の
    // クロージャ）の`bulkRows`は、その間に行われた編集を反映していないため、以前の
    // ように外側の`bulkRows`を直接読んで判定すると、その後の編集・新規入力を無警告で
    // 消しうる。resubmitPendingRangeの後始末と同じく、内容が送信時点のスナップショットと
    // 完全一致する行だけを安全に取り除く対象とする（id一致だけでは、同じidの行へその後
    // 加えた編集まで無警告で消してしまうため、不十分）。
    // ダイアログを閉じるかどうかの判定はsetBulkRows以外の処理（setDialogOpen）にも
    // 必要なため、bulkRowsRef（直前のuseEffectで常に最新のbulkRowsへ同期)を使って
    // 判定する。実際の`bulkRows`自体の書き換えは、この判定結果を転用せず、setBulkRowsの
    // 関数形式updaterの中でReactが渡すその時点の値に対して改めて行う（判定用の参照と、
    // 実際の状態更新を混同しない）
    const submittedSnapshotById = new Map(nonEmptyRows.map(r => [r.id, r]))
    const unchangedSubmittedIdsOf = (rows: BulkRow[]) => new Set(
      rows.filter(r => {
        const original = submittedSnapshotById.get(r.id)
        return original != null && bulkRowContentEqual(r, original)
      }).map(r => r.id)
    )
    const hasOtherUnsentContentIn = (rows: BulkRow[], unchangedIds: Set<string>) => rows.some(r =>
      !unchangedIds.has(r.id) && (
        r.amount.trim() || r.castName.trim() || r.notes.trim()
        || r.worked_hours.trim() || r.bonus.trim() || r.deduction.trim()
        || Object.values(r.customItems).some(v => v.trim())
      ))
    const latestRows = bulkRowsRef.current
    // 219節（Codex点検6回目対応）：この送信が既に別の新しい送信試行にbulkSavingの保持を
    // 譲っていた場合（＝自分より後に別のまとめて登録が始まっていた場合）、ダイアログを
    // 閉じるかどうかの判断もその新しい送信試行に委ねる（自分の古い完了処理で勝手に
    // 閉じない）。実際には他送信の未送信行が残っているはずでhasOtherUnsentContentでも
    // 自然に守られるが、判定根拠をtoken比較でも明確にしておく
    const shouldCloseDialog = activeBulkSubmissionTokenRef.current === tentativeRange.inFlightToken
      && bulkPendingRangesRef.current.length === 0
      && !hasOtherUnsentContentIn(latestRows, unchangedSubmittedIdsOf(latestRows))
    setBulkRows(rows => {
      const unchangedSubmittedIds = unchangedSubmittedIdsOf(rows)
      if (bulkPendingRangesRef.current.length > 0 || hasOtherUnsentContentIn(rows, unchangedSubmittedIds)) {
        const rest = rows.filter(r => !unchangedSubmittedIds.has(r.id))
        return rest.length > 0 ? rest : [emptyBulkRow()]
      }
      return daysInMonthRows()
    })
    if (shouldCloseDialog) setDialogOpen(false)
    // bulkRowsへの反映が終わったため、ここで一時停止を解除する（自分がまだ現在の
    // 保持者である場合のみ。219節（Codex点検6回目対応）参照）
    releaseBulkSavingIfActive(tentativeRange.inFlightToken)
    // Codex点検（6回目）で指摘：応答を待っている間に別の確認待ちが解決され、本体の売上
    // 一覧がそちらで再取得されていた場合、ここで送信前の古い`sales`を基点に単純結合すると、
    // その再取得結果を踏み倒してしまう。表示中の範囲を正式に再取得して反映する（ローカルで
    // 単純結合しない）
    const reconciled = await fetchMainSalesRange(filterFrom || monthStart, filterTo || monthEnd)
    if (!reconciled) {
      toast.error('登録は完了しましたが、売上一覧の表示更新に失敗しました。最新の状態を見るにはページを再読み込みしてください')
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <CardTitle>売上一覧 — {year}年{month}月</CardTitle>
              <p className="text-sm text-muted-foreground mt-1">
                {filtersActive ? '絞り込み合計' : '月合計'}: ¥{monthlyTotal.toLocaleString()}
                <span className="mx-1.5 text-border">・</span>
                女子給合計: ¥{monthlyRewardTotal.toLocaleString()}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                現在の為替レート: {usdJpyRate != null ? `¥${usdJpyRate.toFixed(2)}/$` : '未設定'}
                {autoFetchFx && (
                  <span className="ml-1">
                    （{liveFxRate != null ? '自動取得' : '取得失敗のため手動設定にフォールバック'}）
                  </span>
                )}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <Link href={`/admin/sales?year=${prev.year}&month=${prev.month}`} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
                <ChevronLeft className="h-3.5 w-3.5 mr-0.5" />前月
              </Link>
              <Link href={`/admin/sales?year=${next.year}&month=${next.month}`} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
                翌月<ChevronRight className="h-3.5 w-3.5 ml-0.5" />
              </Link>
              <Button size="sm" variant="outline" disabled={selected.size === 0} onClick={() => setFxDialogOpen(true)}><RefreshCw className="h-3.5 w-3.5 mr-1" />為替を一括変更</Button>
              <Button size="sm" variant="outline" disabled={selected.size === 0} onClick={() => setDailyDialogOpen(true)}>
                選択した{selected.size}件を日払いに変更
              </Button>
              <Button size="sm" onClick={openCreate}><Plus className="h-4 w-4 mr-1" />追加</Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex items-end gap-2 flex-wrap mb-3">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">開始日</Label>
              <Input type="date" className="w-40" value={filterFrom} onChange={e => { setFilterFrom(e.target.value); setPage(1) }} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">終了日</Label>
              <Input type="date" className="w-40" value={filterTo} onChange={e => { setFilterTo(e.target.value); setPage(1) }} />
            </div>
            <Select value={filterCast} onValueChange={v => { if (v) { setFilterCast(v); setPage(1) } }}>
              <SelectTrigger className="w-40">
                <SelectValue>
                  {filterCast === 'all' ? '全キャスト' : (casts.find(c => c.id === filterCast)?.display_name ?? filterCast)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectItem value="all">全キャスト</SelectItem>
                {casts.map(c => <SelectItem key={c.id} value={c.id}>{c.display_name ?? c.id}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filterPlatform} onValueChange={v => { if (v) { setFilterPlatform(v); setPage(1) } }}>
              <SelectTrigger className="w-36">
                <SelectValue>{filterPlatform === 'all' ? '全プラットフォーム' : PLATFORM_LABEL[filterPlatform]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全プラットフォーム</SelectItem>
                <SelectItem value="manual">手入力</SelectItem>
                <SelectItem value="stripchat">STRIPCHAT</SelectItem>
                <SelectItem value="fc2">FC2</SelectItem>
                <SelectItem value="dxlive">DXライブ</SelectItem>
              </SelectContent>
            </Select>
            {filtersActive && (
              <Button size="sm" variant="ghost" onClick={() => { setFilterCast('all'); setFilterPlatform('all'); setFilterFrom(''); setFilterTo(''); setPage(1) }}>
                <X className="h-3.5 w-3.5 mr-1" />絞り込みを解除
              </Button>
            )}
            {salesLoading && <span className="text-xs text-muted-foreground">読み込み中...</span>}
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8">
                  <Checkbox
                    checked={filteredSales.length > 0 && filteredSales.every(s => selected.has(s.id))}
                    onCheckedChange={toggleAllSelected}
                    disabled={filteredSales.length === 0}
                  />
                </TableHead>
                <TableHead>日付</TableHead>
                <TableHead>キャスト</TableHead>
                <TableHead>稼働時間</TableHead>
                <TableHead>プラットフォーム</TableHead>
                <TableHead className="text-right">為替</TableHead>
                <TableHead className="text-right">売上</TableHead>
                <TableHead className="text-right">女子給</TableHead>
                {itemTemplates.map(t => (
                  <TableHead key={t.id} className="text-right whitespace-nowrap">{t.label}</TableHead>
                ))}
                <TableHead>備考</TableHead>
                <TableHead className="text-right">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredSales.length === 0 && (
                <TableRow><TableCell colSpan={10 + itemTemplates.length} className="text-center text-muted-foreground py-8">
                  {filtersActive ? '絞り込み条件に一致する売上がありません' : '売上データがありません'}
                </TableCell></TableRow>
              )}
              {pagedSales.map(sale => {
                const baseReward = Math.floor(Number(sale.amount) * effectiveRewardRate(sale, castRewardRateById[sale.cast_id] ?? 0, castPlatformRatesById[sale.cast_id], castDailyRateById[sale.cast_id], castPlatformDailyRatesById[sale.cast_id]))
                const customTotal = customItemsTotal(sale.custom_items)
                const reward = baseReward + Number(sale.bonus) - Number(sale.deduction) + customTotal
                const salesAmount = salesAmountOf(sale) + includedInSalesTotal(sale.custom_items, includedInSalesLabels)
                const rowCustomItems = parseCustomItems(sale.custom_items)
                const overridePct = sale.reward_rate_override != null ? Number(sale.reward_rate_override) * 100 : null
                return (
                  <TableRow key={sale.id}>
                    <TableCell>
                      <Checkbox checked={selected.has(sale.id)} onCheckedChange={() => toggleOneSelected(sale.id)} />
                    </TableCell>
                    <TableCell>{format(new Date(sale.date), 'M/d(E)', { locale: ja })}</TableCell>
                    <TableCell>{sale.cast?.display_name ?? '—'}</TableCell>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                      {sale.worked_hours != null ? `${Number(sale.worked_hours)}h` : '—'}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1 flex-wrap">
                        <Badge variant="outline">{PLATFORM_LABEL[sale.platform] ?? sale.platform}</Badge>
                        {sale.is_daily_payment && (
                          <Badge variant="secondary" className="whitespace-nowrap">
                            日払い済み{sale.daily_payment_at && `（${format(new Date(sale.daily_payment_at), 'M/d HH:mm', { locale: ja })}）`}
                          </Badge>
                        )}
                        {/* ④節: 日払いとは無関係に設定できる、この売上1件だけの報酬率上書き。0%上書きもnullと区別して表示する */}
                        {overridePct != null && (
                          <Badge variant="outline" className="whitespace-nowrap border-dashed">
                            報酬率上書き {overridePct % 1 === 0 ? overridePct : overridePct.toFixed(1)}%
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right text-xs text-muted-foreground whitespace-nowrap">
                      {sale.fx_rate_snapshot != null ? (
                        <>
                          ¥{Number(sale.fx_rate_snapshot).toFixed(2)}/$
                          {sale.usd_amount != null && (
                            <span className="block">(${Number(sale.usd_amount).toFixed(2)})</span>
                          )}
                        </>
                      ) : '—'}
                    </TableCell>
                    <TableCell className="text-right">¥{salesAmount.toLocaleString()}</TableCell>
                    <TableCell className="text-right">
                      ¥{reward.toLocaleString()}
                      {(Number(sale.bonus) > 0 || Number(sale.deduction) > 0) && (
                        <span className="block text-[10px] text-muted-foreground">
                          {Number(sale.bonus) > 0 && `+¥${Number(sale.bonus).toLocaleString()}`}
                          {Number(sale.bonus) > 0 && Number(sale.deduction) > 0 && ' '}
                          {Number(sale.deduction) > 0 && `-¥${Number(sale.deduction).toLocaleString()}`}
                        </span>
                      )}
                    </TableCell>
                    {itemTemplates.map(t => {
                      const item = rowCustomItems.find(i => i.label === t.label)
                      return (
                        <TableCell key={t.id} className="text-right text-xs text-muted-foreground whitespace-nowrap">
                          {item ? `¥${item.amount.toLocaleString()}` : '—'}
                        </TableCell>
                      )
                    })}
                    <TableCell>{sale.notes ?? '—'}</TableCell>
                    <TableCell className="text-right space-x-1">
                      <Button size="icon" variant="ghost" onClick={() => startEdit(sale)}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button size="icon" variant="ghost" onClick={() => handleDelete(sale.id)}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
          <Pagination
            page={page} totalPages={totalPages} pageSize={pageSize} totalItems={totalItems}
            onPageChange={setPage} onPageSizeChange={setPageSize}
          />
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className={mode === 'bulk' ? 'sm:max-w-4xl' : 'sm:max-w-lg'}>
          <DialogHeader>
            <DialogTitle>{editing ? '売上を編集' : '売上を登録'}</DialogTitle>
          </DialogHeader>

          {!editing && (
            <div className="inline-flex rounded-md border p-0.5 w-fit">
              <button
                type="button" onClick={() => setMode('single')}
                className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded text-sm transition-colors', mode === 'single' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent')}
              >
                <FileEdit className="h-3.5 w-3.5" />1件ずつ
              </button>
              <button
                type="button" onClick={() => setMode('bulk')}
                className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded text-sm transition-colors', mode === 'bulk' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent')}
              >
                <Table2 className="h-3.5 w-3.5" />まとめて登録
              </button>
            </div>
          )}

          {mode === 'single' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label required>キャスト</Label>
                  <Select
                    value={castOptionKey}
                    onValueChange={v => {
                      if (!v) return
                      const opt = castOptions.find(o => o.key === v)
                      if (!opt) return
                      setCastOptionKey(v)
                      setForm({ ...form, cast_id: opt.castId })
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="選択">
                        {castOptionKey ? castOptions.find(o => o.key === castOptionKey)?.label : undefined}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      {castOptions.map(o => <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label required>日付</Label>
                  <Input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} />
                </div>
                {enabledPlatforms.length > 0 && (
                  <div className="space-y-1.5">
                    <Label>プラットフォーム</Label>
                    <Select value={form.platform} onValueChange={v => { if (v) setForm({ ...form, platform: v as 'manual' | PlatformKey }) }}>
                      <SelectTrigger><SelectValue>{PLATFORM_LABEL[form.platform]}</SelectValue></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="manual">手入力</SelectItem>
                        {enabledPlatforms.includes('stripchat') && <SelectItem value="stripchat">STRIPCHAT</SelectItem>}
                        {enabledPlatforms.includes('fc2') && <SelectItem value="fc2">FC2</SelectItem>}
                        {enabledPlatforms.includes('dxlive') && <SelectItem value="dxlive">DXライブ</SelectItem>}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                {form.platform === 'manual' ? (
                  <div className="space-y-1.5">
                    <Label required>売上金額（円）</Label>
                    <Input type="number" min="0" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} placeholder="0" />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label required>{form.platform === 'stripchat' ? 'TK数' : 'ポイント数'}</Label>
                    <Input type="number" min="0" value={form.raw_units} onChange={e => setForm({ ...form, raw_units: e.target.value })} placeholder="0" />
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label>稼働時間（時間）</Label>
                  <Input type="number" min="0" step="0.25" value={form.worked_hours} onChange={e => setForm({ ...form, worked_hours: e.target.value })} placeholder="0" />
                </div>
                {bonusFieldVisible && (
                  <div className="space-y-1.5">
                    <Label>{bonusFieldLabel}（円）</Label>
                    <Input type="number" min="0" value={form.bonus} onChange={e => setForm({ ...form, bonus: e.target.value })} placeholder="0" />
                  </div>
                )}
                {deductionFieldVisible && (
                  <div className="space-y-1.5">
                    <Label>{deductionFieldLabel}（円）</Label>
                    <Input type="number" min="0" value={form.deduction} onChange={e => setForm({ ...form, deduction: e.target.value })} placeholder="0" />
                  </div>
                )}
                <div className="space-y-1.5 col-span-2">
                  <Label>備考</Label>
                  <Input value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} />
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t">
                <Label className="text-xs text-muted-foreground font-normal">追加項目（指名料など・マイナス値で控除も可）</Label>
                {form.custom_items.some(it => it.templateId) && (
                  <div className="grid grid-cols-2 gap-3">
                    {form.custom_items.map((item, i) => item.templateId && (
                      <div key={item.templateId} className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground font-normal">
                          {item.label}（{NOTICE_ITEM_UNIT_LABEL[item.unit] ?? item.unit}）
                        </Label>
                        {item.unit === 'jpy' ? (
                          includedInSalesLabels.has(item.label) ? (
                            <div className="flex items-center gap-2">
                              <Input
                                type="number" placeholder="0" value={item.amount}
                                onChange={e => setForm({ ...form, custom_items: form.custom_items.map((it, idx) => idx === i ? { ...it, amount: e.target.value } : it) })}
                              />
                              <span className="text-xs text-muted-foreground whitespace-nowrap">
                                → 女子給¥{calcJpyItemReward(parseFloat(item.amount) || 0, form.cast_id, true).toLocaleString()}
                              </span>
                            </div>
                          ) : (
                            <Input
                              type="number" placeholder="0" value={item.amount}
                              onChange={e => setForm({ ...form, custom_items: form.custom_items.map((it, idx) => idx === i ? { ...it, amount: e.target.value } : it) })}
                            />
                          )
                        ) : (
                          <div className="flex items-center gap-2">
                            <Input
                              type="number" placeholder={`数量（${NOTICE_ITEM_UNIT_LABEL[item.unit] ?? item.unit}）`}
                              value={item.rawUnits}
                              onChange={e => setForm({ ...form, custom_items: form.custom_items.map((it, idx) => idx === i ? { ...it, rawUnits: e.target.value } : it) })}
                            />
                            <span className="text-xs text-muted-foreground whitespace-nowrap">
                              → 女子給¥{calcItemAmount(item.unit, item.rawUnits).toLocaleString()}
                            </span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {form.custom_items.some(it => !it.templateId) && (
                  <div className="space-y-2">
                    {form.custom_items.map((item, i) => !item.templateId && (
                      <div key={i} className="flex items-center gap-2">
                        <Input
                          placeholder="項目名（例: 指名料）" value={item.label}
                          onChange={e => setForm({ ...form, custom_items: form.custom_items.map((it, idx) => idx === i ? { ...it, label: e.target.value } : it) })}
                        />
                        <Input
                          type="number" className="w-28" placeholder="金額" value={item.amount}
                          onChange={e => setForm({ ...form, custom_items: form.custom_items.map((it, idx) => idx === i ? { ...it, amount: e.target.value } : it) })}
                        />
                        <Button size="icon" variant="ghost" onClick={() => setForm({ ...form, custom_items: form.custom_items.filter((_, idx) => idx !== i) })}>
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {(preview || formIncludedSalesTotal !== 0 || (form.platform === 'manual' && form.amount.trim() !== '')) && (
                <p className="text-sm text-muted-foreground">
                  売上: <span className="font-medium text-foreground">¥{((form.platform === 'manual' ? (parseFloat(form.amount) || 0) : (previewSalesAmount ?? 0)) + formIncludedSalesTotal).toLocaleString()}</span>
                  {preview?.usd != null && ` （$${preview.usd.toFixed(2)}）`}
                  {preview?.usd != null && usdJpyRate != null && ` ・ 為替レート: ¥${usdJpyRate.toFixed(2)}/$`}
                </p>
              )}

              <div className="pt-3 border-t space-y-3">
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <Checkbox
                    checked={form.is_daily_payment}
                    onCheckedChange={c => setForm({
                      ...form,
                      is_daily_payment: !!c,
                      daily_payment_at: c ? (form.daily_payment_at || toDatetimeLocal(new Date().toISOString())) : '',
                    })}
                  />
                  日払い済み（この回だけ単価を上書きする）
                </label>
                {form.is_daily_payment && (
                  <div className="grid grid-cols-2 gap-3 pl-1">
                    {form.platform !== 'manual' && (
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground font-normal">単価上書き（1{form.platform === 'stripchat' ? 'TK' : 'pt'}＝◯円）</Label>
                        <Input type="number" min="0" step="0.01" value={form.rate_override} onChange={e => setForm({ ...form, rate_override: e.target.value })} placeholder="通常の計算式/固定単価を使う場合は空欄" />
                      </div>
                    )}
                    <div className="space-y-1.5 col-span-2">
                      <Label className="text-xs text-muted-foreground font-normal">日払い済み日時</Label>
                      <Input type="datetime-local" value={form.daily_payment_at} onChange={e => setForm({ ...form, daily_payment_at: e.target.value })} />
                    </div>
                  </div>
                )}
              </div>

              {/* ④節: 日払い済みとは無関係に、この売上1件だけ報酬率を上書きする設定。
                  日払い済みチェックの有無に関わらず常に表示・保存される（意図的に別セクションにして、
                  上の「日払い済み」操作と混同しないようにしている） */}
              <div className="pt-3 border-t space-y-1.5">
                <Label className="text-xs text-muted-foreground font-normal">この売上だけ報酬率を上書き（日払いとは別・任意）</Label>
                <div className="relative max-w-40">
                  <Input
                    type="number" min="0" max="100" step="1" className="pr-8"
                    value={form.reward_rate_override} onChange={e => setForm({ ...form, reward_rate_override: e.target.value })}
                    placeholder="通常の報酬率を使う場合は空欄"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">%</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  空欄＝上書きなし（通常どおり計算）。0を入力すると0％として上書きします（空欄とは区別されます）。
                </p>
                {rateTemplates.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {rateTemplates.map(v => (
                      <button
                        key={v} type="button" onClick={() => applyRateTemplate(v, 'form')}
                        className="px-2 py-0.5 rounded-full border text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                      >
                        {v}%
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setDialogOpen(false)}>キャンセル</Button>
                <Button onClick={handleSave}><Plus className="h-4 w-4 mr-1" />{editing ? '更新' : '登録'}</Button>
              </div>
            </div>
          )}

          {mode === 'bulk' && (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">
                外部サイトの表をコピーして、セルをクリックしてから貼り付けられます（複数行・複数列まとめてOK）。日付はその月の全日を用意しています。
                {enabledPlatforms.length > 0 && 'プラットフォームは行ごとに設定できます。'}
              </p>
              <p className="text-xs text-muted-foreground">
                現在の為替レート: {usdJpyRate != null ? `¥${usdJpyRate.toFixed(2)}/$` : '未設定'}
              </p>

              <div className="flex items-end gap-2 flex-wrap p-2.5 rounded-lg border bg-muted/30">
                <div className="space-y-1.5 w-44">
                  <Label className="text-xs">キャストを一括設定</Label>
                  <Select value={bulkCastFill} onValueChange={v => { if (v) setBulkCastFill(v) }}>
                    <SelectTrigger className="h-8">
                      <SelectValue placeholder="選択">
                        {bulkCastFill ? (casts.find(c => c.id === bulkCastFill)?.display_name ?? bulkCastFill) : undefined}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      {casts.map(c => <SelectItem key={c.id} value={c.id}>{c.display_name ?? c.id}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <Button size="sm" variant="outline" onClick={applyCastToAllRows} disabled={!bulkCastFill || bulkSaving}>全行に適用</Button>

                {enabledPlatforms.length > 0 && (
                  <>
                    <div className="space-y-1.5 w-44">
                      <Label className="text-xs">プラットフォームを一括設定</Label>
                      <Select value={bulkPlatformFill} onValueChange={v => { if (v) setBulkPlatformFill(v as 'manual' | PlatformKey) }}>
                        <SelectTrigger className="h-8"><SelectValue>{PLATFORM_LABEL[bulkPlatformFill]}</SelectValue></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="manual">手入力</SelectItem>
                          {enabledPlatforms.includes('stripchat') && <SelectItem value="stripchat">STRIPCHAT</SelectItem>}
                          {enabledPlatforms.includes('fc2') && <SelectItem value="fc2">FC2</SelectItem>}
                          {enabledPlatforms.includes('dxlive') && <SelectItem value="dxlive">DXライブ</SelectItem>}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button size="sm" variant="outline" onClick={applyPlatformToAllRows} disabled={bulkSaving}>全行に適用</Button>
                  </>
                )}
              </div>

              <datalist id="cast-name-options">
                {castOptions.map(o => <option key={o.key} value={o.label} />)}
              </datalist>

              <div className="overflow-auto border rounded-lg max-h-[55vh]">
                <table className="w-full text-sm border-collapse">
                  <thead className="sticky top-0 z-10 bg-muted">
                    <tr className="bg-muted/50">
                      <th className="text-left font-medium px-2 py-1.5 border-b whitespace-nowrap">日付</th>
                      <th className="text-left font-medium px-2 py-1.5 border-b whitespace-nowrap">キャスト</th>
                      {enabledPlatforms.length > 0 && <th className="text-left font-medium px-2 py-1.5 border-b whitespace-nowrap">プラットフォーム</th>}
                      <th className="text-left font-medium px-2 py-1.5 border-b whitespace-nowrap">金額/数量</th>
                      {itemTemplates.map(t => (
                        <th key={t.id} className="text-left font-medium px-2 py-1.5 border-b whitespace-nowrap">
                          {t.label}（{NOTICE_ITEM_UNIT_LABEL[t.unit] ?? t.unit}）
                        </th>
                      ))}
                      <th className="text-left font-medium px-2 py-1.5 border-b whitespace-nowrap">売上</th>
                      <th className="text-left font-medium px-2 py-1.5 border-b whitespace-nowrap">時間</th>
                      {bonusFieldVisible && <th className="text-left font-medium px-2 py-1.5 border-b whitespace-nowrap">{bonusFieldLabel}</th>}
                      {deductionFieldVisible && <th className="text-left font-medium px-2 py-1.5 border-b whitespace-nowrap">{deductionFieldLabel}</th>}
                      <th className="text-left font-medium px-2 py-1.5 border-b whitespace-nowrap min-w-[12rem]">備考</th>
                      <th className="w-8 border-b" />
                    </tr>
                  </thead>
                  <tbody>
                    {bulkRows.map((row, rowIndex) => {
                      const rowIncludedSalesTotal = itemTemplates.reduce((sum, t) => {
                        if (!includedInSalesLabels.has(t.label)) return sum
                        const rawUnits = row.customItems[t.id] ?? ''
                        if (!rawUnits.trim()) return sum
                        return sum + calcSalesAmountForTotal(t.unit, rawUnits)
                      }, 0)
                      const baseSalesAmount = row.platform !== 'manual' && row.amount.trim() && !Number.isNaN(parseFloat(row.amount))
                        ? calcPlatformFormulaAmount(row.platform, parseFloat(row.amount), platformSettings[row.platform], usdJpyRate)
                        : (row.platform === 'manual' && row.amount.trim() && !Number.isNaN(parseFloat(row.amount)) ? parseFloat(row.amount) : null)
                      return (
                      <tr key={row.id}>
                        <td className="p-0.5 border-b">
                          <input
                            type="date" value={row.date} disabled={bulkSaving}
                            onChange={e => updateBulkCell(row.id, 'date', e.target.value)}
                            onPaste={e => handleBulkPaste(e, rowIndex, pasteColIndex('date'))}
                            className="w-full h-8 px-1.5 rounded border-0 bg-transparent text-xs focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60"
                          />
                        </td>
                        <td className="p-0.5 border-b">
                          <input
                            list="cast-name-options" value={row.castName} placeholder="キャスト名" disabled={bulkSaving}
                            onChange={e => updateBulkCell(row.id, 'castName', e.target.value)}
                            onPaste={e => handleBulkPaste(e, rowIndex, pasteColIndex('castName'))}
                            className="w-full h-8 px-1.5 rounded border-0 bg-transparent text-xs focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60"
                          />
                        </td>
                        {enabledPlatforms.length > 0 && (
                          <td className="p-0.5 border-b">
                            <select
                              value={row.platform} disabled={bulkSaving}
                              onChange={e => updateBulkCell(row.id, 'platform', e.target.value)}
                              className="w-full h-8 px-1.5 rounded border-0 bg-transparent text-xs focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60"
                            >
                              <option value="manual">手入力</option>
                              {enabledPlatforms.includes('stripchat') && <option value="stripchat">STRIPCHAT</option>}
                              {enabledPlatforms.includes('fc2') && <option value="fc2">FC2</option>}
                              {enabledPlatforms.includes('dxlive') && <option value="dxlive">DXライブ</option>}
                            </select>
                          </td>
                        )}
                        <td className="p-0.5 border-b">
                          <input
                            type="number" value={row.amount} disabled={bulkSaving}
                            placeholder={row.platform === 'manual' ? '円' : row.platform === 'stripchat' ? 'TK数' : 'pt数'}
                            onChange={e => updateBulkCell(row.id, 'amount', e.target.value)}
                            onPaste={e => handleBulkPaste(e, rowIndex, pasteColIndex('amount'))}
                            className="w-full h-8 px-1.5 rounded border-0 bg-transparent text-xs focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60"
                          />
                        </td>
                        {itemTemplates.map(t => (
                          <td key={t.id} className="p-0.5 border-b">
                            <input
                              type="number" value={row.customItems[t.id] ?? ''} disabled={bulkSaving}
                              placeholder={t.unit === 'jpy' ? '円' : `数量(${NOTICE_ITEM_UNIT_LABEL[t.unit] ?? t.unit})`}
                              onChange={e => updateBulkCell(row.id, `item:${t.id}`, e.target.value)}
                              onPaste={e => handleBulkPaste(e, rowIndex, pasteColIndex(`item:${t.id}`))}
                              className="w-full h-8 px-1.5 rounded border-0 bg-transparent text-xs focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60"
                            />
                          </td>
                        ))}
                        <td className="p-0.5 border-b">
                          <div className="w-full h-8 px-1.5 flex items-center text-xs text-muted-foreground whitespace-nowrap">
                            {baseSalesAmount != null ? `¥${(baseSalesAmount + rowIncludedSalesTotal).toLocaleString()}` : '—'}
                          </div>
                        </td>
                        <td className="p-0.5 border-b">
                          <input
                            type="number" step="0.25" value={row.worked_hours} placeholder="0" disabled={bulkSaving}
                            onChange={e => updateBulkCell(row.id, 'worked_hours', e.target.value)}
                            onPaste={e => handleBulkPaste(e, rowIndex, pasteColIndex('worked_hours'))}
                            className="w-full h-8 px-1.5 rounded border-0 bg-transparent text-xs focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60"
                          />
                        </td>
                        {bonusFieldVisible && (
                          <td className="p-0.5 border-b">
                            <input
                              type="number" value={row.bonus} placeholder="0" disabled={bulkSaving}
                              onChange={e => updateBulkCell(row.id, 'bonus', e.target.value)}
                              onPaste={e => handleBulkPaste(e, rowIndex, pasteColIndex('bonus'))}
                              className="w-full h-8 px-1.5 rounded border-0 bg-transparent text-xs focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60"
                            />
                          </td>
                        )}
                        {deductionFieldVisible && (
                          <td className="p-0.5 border-b">
                            <input
                              type="number" value={row.deduction} placeholder="0" disabled={bulkSaving}
                              onChange={e => updateBulkCell(row.id, 'deduction', e.target.value)}
                              onPaste={e => handleBulkPaste(e, rowIndex, pasteColIndex('deduction'))}
                              className="w-full h-8 px-1.5 rounded border-0 bg-transparent text-xs focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60"
                            />
                          </td>
                        )}
                        <td className="p-0.5 border-b">
                          <input
                            value={row.notes} placeholder="備考" disabled={bulkSaving}
                            onChange={e => updateBulkCell(row.id, 'notes', e.target.value)}
                            onPaste={e => handleBulkPaste(e, rowIndex, pasteColIndex('notes'))}
                            className="w-full h-8 px-1.5 rounded border-0 bg-transparent text-xs focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60"
                          />
                        </td>
                        <td className="p-0.5 border-b text-center">
                          <button type="button" onClick={() => removeBulkRow(row.id)} disabled={bulkSaving} className="text-muted-foreground hover:text-destructive disabled:opacity-60" aria-label="この行を削除">
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <Button size="sm" variant="outline" onClick={addBulkRow} disabled={bulkSaving}><Plus className="h-3.5 w-3.5 mr-1" />行を追加</Button>

              {bulkPendingRanges.length > 0 && (() => {
                const currentDates = bulkRows.filter(r => r.amount.trim()).map(r => r.date).filter(Boolean).sort()
                const currentOverlap = findOverlappingPendingRange(currentDates, bulkPendingRanges)
                return (
                  <div className="space-y-2 rounded-md border border-destructive/50 bg-destructive/5 px-3 py-2 text-sm">
                    <p>
                      前回までの送信で、通信結果が確認できなかった期間が{bulkPendingRanges.length}件残っています。
                      <strong>「同じ内容で送信し直す」は、元の送信が後から成立していても二重には登録されません</strong>
                      （同じ送信試行として扱われ、既に保存済みであればその結果をそのまま反映するだけです）。
                      内容を変えて別の売上として登録したい場合は、先に「確認済みにする」で確認待ちを解除してから、
                      改めて新規入力してください。
                      下のプレビューは直後の時点の参考情報であり、<strong>「見つからない」ことの証明にはなりません</strong>
                      （元の送信がサーバー側でまだ処理中の場合、その後に表示なしでコミットされることがあります）。
                      「確認済みにする」は<strong>確認待ちを解除するだけで、この操作で売上は登録されません</strong>。
                    </p>
                    {currentOverlap && (
                      <p className="text-destructive">
                        今の入力内容のうち{currentDates.filter(d => d >= currentOverlap.from && d <= currentOverlap.to).map(d => format(new Date(d), 'M/d', { locale: ja })).join('、')}は、
                        下の確認待ち（{format(new Date(currentOverlap.from), 'M/d', { locale: ja })}〜{format(new Date(currentOverlap.to), 'M/d', { locale: ja })}）と重なっているため送信できません。
                      </p>
                    )}
                    <ul className="space-y-2">
                      {bulkPendingRanges.map(range => (
                        <li key={range.id} className="rounded border bg-background p-2 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium">
                              {format(new Date(range.from), 'M/d(E)', { locale: ja })}〜{format(new Date(range.to), 'M/d(E)', { locale: ja })}
                            </span>
                            <div className="flex gap-1.5">
                              {/* 190節Codex点検（残存P1対応）：送信応答を待っている最中（inFlight）は
                                  再確認・確認済みにするのどちらも操作できない。結果がまだ無いものを
                                  「見つからない」と誤認して解除すると、応答が返った時点で二重登録になりうる */}
                              <Button size="sm" variant="outline" onClick={() => refreshPendingRange(range.id)} disabled={range.inFlight || salesLoading || range.loading}>
                                <RefreshCw className="h-3.5 w-3.5 mr-1" />再確認する
                              </Button>
                              {/* Codex点検（2回目）で指摘：確認できていない（取得中・取得失敗の）状態のまま
                                  解除できると、保存状況が不明なまま再送可能になってしまう */}
                              <Button size="sm" variant="outline" onClick={() => resolvePendingRange(range.id)} disabled={range.inFlight || range.loading || range.refreshFailed}>確認済みにする</Button>
                              {/* §214の恒久対応：同じattempt_idで再送するため、元の送信が遅れて成立していても
                                  二重には登録されない（サーバー側のsubmit_bulk_sales RPCが保証する）。
                                  Codex点検で検出：この恒久対応より前に保存された確認待ち（payloadsが
                                  無い）は再送できないため、ここでは表示しない */}
                              {!!range.payloads?.length && (
                                <Button size="sm" variant="outline" onClick={() => resubmitPendingRange(range.id)} disabled={range.inFlight}>
                                  同じ内容で送信し直す
                                </Button>
                              )}
                            </div>
                          </div>
                          {!range.inFlight && !range.payloads?.length && (
                            <p className="text-xs text-muted-foreground">
                              この確認待ちは更新前の記録のため、「同じ内容で送信し直す」は使えません。売上一覧で保存状況を確認してから「確認済みにする」で解除してください。
                            </p>
                          )}
                          {range.inFlight ? (
                            <div className="space-y-1.5">
                              <p className="text-muted-foreground">送信処理中です（応答を待っています）。完了するまで、このタブでも他のタブでも確認・解除はできません。</p>
                              {Date.now() - range.claimedAt >= IN_FLIGHT_STALE_MS && (
                                <div className="rounded border border-amber-500/50 bg-amber-500/5 p-1.5 space-y-1">
                                  <p className="text-xs text-muted-foreground">
                                    送信開始から長時間応答がありません。元のタブ（この操作を行った画面）が閉じられた可能性があります。
                                    まだそのタブが開いている場合は、処理が終わるまでお待ちください。
                                    閉じてしまった場合や、応答が無いと確実に分かる場合にだけ押してください
                                    （押しても登録は行われません。確認待ちへ切り替えるだけです）。
                                  </p>
                                  <Button size="sm" variant="outline" onClick={async () => {
                                    const applied = await markPendingRangeAmbiguous(range.id)
                                    // 219節（Codex点検3回目・P2対応）：元の送信（handleBulkSubmit）の
                                    // 応答が実際には戻ってこない場合、bulkSavingはその呼び出し自身の
                                    // 完了処理でしか解除されないため、管理者がここで確認対象へ切り替えても
                                    // このタブの入力欄・「まとめて登録」ボタンがページ再読み込みまで
                                    // 操作不能のまま残ってしまう。切り替えが実際に反映された場合は、
                                    // このタブの送信待ち状態（bulkSaving）もここで解除する。
                                    // 219節（Codex点検6回目対応）：ここで対象にしているrangeが、
                                    // 現在bulkSavingを保持している送信試行そのものである場合に限る
                                    // （この一覧には、既に別の新しい送信が始まった後も残る、無関係な
                                    // 古い確認待ちが表示されている場合があり、それを対象にこのボタンを
                                    // 押しても、現在進行中の別の送信のbulkSavingまで解除してはならない）
                                    if (applied) releaseBulkSavingIfActive(range.inFlightToken)
                                  }}>
                                    応答なしのため確認対象にする
                                  </Button>
                                </div>
                              )}
                            </div>
                          ) : range.loading ? (
                            <p className="text-muted-foreground">登録状況を確認中です…</p>
                          ) : range.refreshFailed ? (
                            <p className="text-muted-foreground">登録状況の再取得に失敗しました（「再確認する」で再試行できます）</p>
                          ) : range.preview.length === 0 ? (
                            <p className="text-muted-foreground">この期間に登録は見つかりませんでした（保存されていない可能性が高いですが、サーバー側で処理中の場合もあるため断定はできません）</p>
                          ) : (
                            <div className="max-h-32 overflow-y-auto rounded border">
                              <table className="w-full text-xs">
                                <tbody>
                                  {range.preview.map(s => (
                                    <tr key={s.id} className="border-b last:border-b-0">
                                      <td className="px-2 py-1 whitespace-nowrap">{format(new Date(s.date), 'M/d(E)', { locale: ja })}</td>
                                      <td className="px-2 py-1">{s.cast?.display_name ?? '—'}</td>
                                      <td className="px-2 py-1">{PLATFORM_LABEL[s.platform] ?? s.platform}</td>
                                      <td className="px-2 py-1 text-right whitespace-nowrap">¥{salesAmountOf(s).toLocaleString()}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })()}

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setDialogOpen(false)}>キャンセル</Button>
                {bulkPendingRanges.length > 0 && (
                  <Button variant="outline" onClick={dismissAmbiguousBulk} disabled={bulkSaving || salesLoading}>入力内容を破棄</Button>
                )}
                <Button
                  onClick={handleBulkSubmit}
                  disabled={bulkSaving || salesLoading || !!findOverlappingPendingRange(
                    bulkRows.filter(r => r.amount.trim()).map(r => r.date).filter(Boolean),
                    bulkPendingRanges
                  )}
                >
                  <Plus className="h-4 w-4 mr-1" />{bulkSaving ? '登録中...' : 'まとめて登録'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={fxDialogOpen} onOpenChange={o => { setFxDialogOpen(o); if (!o) setFxNewRate('') }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>為替レートを一括変更</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              選択した{selected.size}件のうち、為替レートを使用しているプラットフォーム売上の金額を、新しいレートで再計算します。
            </p>
            <div className="rounded-md border px-3 py-2 text-sm">
              対象件数: <span className="font-medium">{fxTargets.length}件</span>
              {fxTargets.length === 0 && <span className="text-muted-foreground">（対象となる売上を選択してください）</span>}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">新しい為替レート（USD/JPY）</Label>
              <Input
                type="number" min="0" step="0.01" value={fxNewRate}
                onChange={e => setFxNewRate(e.target.value)}
                placeholder={usdJpyRate != null ? `現在の設定値: ${usdJpyRate}` : '例: 150.5'}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setFxDialogOpen(false)}>キャンセル</Button>
              <Button onClick={handleFxBulkChange} disabled={fxSaving || fxTargets.length === 0}>
                <RefreshCw className="h-3.5 w-3.5 mr-1" />{fxSaving ? '更新中...' : `${fxTargets.length}件を更新`}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={dailyDialogOpen} onOpenChange={o => { if (o) setDailyDialogOpen(true); else closeDailyDialog() }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>選択した売上を日払いに変更</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-md border px-3 py-2 text-sm">
              対象件数: <span className="font-medium">{selected.size}件</span>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground font-normal">個別の報酬率上書き（日払い済みへの変更とは独立。既定では変更しません）</Label>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 text-sm">
                  <input type="radio" name="bulkDailyOverrideMode" checked={bulkDailyOverrideMode === 'keep'} onChange={() => setBulkDailyOverrideMode('keep')} />
                  既存の個別報酬率を維持する（0%・未設定を含めて変更しない）
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="radio" name="bulkDailyOverrideMode" checked={bulkDailyOverrideMode === 'set'} onChange={() => setBulkDailyOverrideMode('set')} />
                  指定した率に変更する
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="radio" name="bulkDailyOverrideMode" checked={bulkDailyOverrideMode === 'clear'} onChange={() => setBulkDailyOverrideMode('clear')} />
                  個別設定を解除する（キャストごとの日払い時の報酬率、未設定なら通常の報酬率に従う）
                </label>
              </div>
              {bulkDailyOverrideMode === 'set' && (
                <>
                  <div className="relative">
                    <Input
                      type="number" min="0" max="100" step="1" className="pr-8" value={bulkDailyRate}
                      onChange={e => setBulkDailyRate(e.target.value)}
                      placeholder="0〜100（0%も指定できます）"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">%</span>
                  </div>
                  {rateTemplates.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {rateTemplates.map(v => (
                        <button
                          key={v} type="button" onClick={() => applyRateTemplate(v, 'bulkDaily')}
                          className="px-2 py-0.5 rounded-full border text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                        >
                          {v}%
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground font-normal">日払い済み日時（空欄で現在時刻）</Label>
              <Input type="datetime-local" value={bulkDailyAt} onChange={e => setBulkDailyAt(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={closeDailyDialog}>キャンセル</Button>
              <Button onClick={handleBulkDailyChange} disabled={bulkDailySaving || selected.size === 0 || (bulkDailyOverrideMode === 'set' && bulkDailyRate.trim() === '')}>
                {bulkDailySaving ? '更新中...' : `${selected.size}件を日払いに変更`}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
