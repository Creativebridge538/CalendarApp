import { Document, Page, Text, View, StyleSheet, Font } from '@react-pdf/renderer'
import { format } from 'date-fns'
import { ja } from 'date-fns/locale'
import path from 'path'
import { buildNoticeSummaryRows, type NoticeContent } from './payment-notice-data'
import { DEFAULT_NOTICE_FOOTER_TEXT } from './notice-template'
import { toJSTWallClock } from './jst'

let fontRegistered = false
// 同一の可変フォントファイル（NotoSansJP[wght].ttf）を単一のfamilyの下でfontWeight
// 400/700の2つとして登録すると、@react-pdf/renderer内部のpdfkitが行う埋め込み済み
// フォントの重複排除処理（フォント内部のPostScript名・head表の内容で同一性判定する
// 仕組み）が両者を「同じフォント」とみなして1つの埋め込みフォントに統合してしまい、
// 太字側で特定の金額の先頭桁が描画から欠落する不具合があった（201節Codex点検・203節の
// 通知書照合で検出）。
//
// 最初の修正案（同一ファイルのバイト単位の複製を作り、head表のcheckSumAdjustment
// （フォントファイルの整合性検査用の4バイト）だけを変更して「別ファイル」として
// 登録する案）は、family名こそ分かれるがファイル内部の同一性判定自体は回避できておらず、
// かつ複製ファイル側のcheckSumAdjustmentが仕様上の正しい値と不整合になる（OpenType
// 仕様：head.checkSumAdjustment = 0xB1B0AFBA − (その値を0にした状態でのファイル全体の
// 32bitビッグエンディアンのチェックサム和)。複製ファイルはこの値を満たしていなかった）
// ことが判明したため不採用とした。
//
// 採用した方法：Google Noto CJKプロジェクトの公式配布（notofonts/noto-cjk リポジトリ、
// GitHub Release「Sans2.004」のアセット「16_NotoSansJP.zip」、
// https://github.com/notofonts/noto-cjk/releases/download/Sans2.004/16_NotoSansJP.zip ）
// に収録されている、本来から別々に作られた静的ウェイトのOTF（CFF）ファイル
// NotoSansJP-Regular.otf・NotoSansJP-Bold.otfをそのまま使用する。可変フォントの
// 複製ではなく最初から独立した別ファイルのため、pdfkitの重複排除が誤って統合する
// 問題がそもそも発生しない。両ファイルとも上記のhead.checkSumAdjustment仕様を
// 満たす（内部的に正しい）ことを確認済み。ライセンスはSIL Open Font License 1.1
// （同梱のpublic/fonts/NotoSansJP-OFL-LICENSE.txt。配布物にライセンス条文の同梱が
// 条件＝OFL第2項。フォント自体を変更していないため「Modified Version」には該当せず
// 予約フォント名の制約（第3項）も問題にならない。生成したPDF文書自体にOFLの継承は
// 不要＝第5項「このライセンスを維持する義務は、このフォントソフトウェアを使って
// 作成された文書には適用されない」）。
// （報酬率・売上集計等の計算ロジックは未変更）
function ensureFont() {
  if (fontRegistered) return
  const regularFontPath = path.join(process.cwd(), 'public/fonts/NotoSansJP-Regular.otf')
  const boldFontPath = path.join(process.cwd(), 'public/fonts/NotoSansJP-Bold.otf')
  Font.register({ family: 'NotoSansJP', fonts: [{ src: regularFontPath, fontWeight: 400 }] })
  Font.register({ family: 'NotoSansJP-Bold', fonts: [{ src: boldFontPath, fontWeight: 700 }] })
  fontRegistered = true
}

const styles = StyleSheet.create({
  page: { fontFamily: 'NotoSansJP', padding: '14mm 16mm', fontSize: 10 },
  titleRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end',
    paddingBottom: 6, borderBottomWidth: 2, borderBottomColor: '#1a1a1a', marginBottom: 18,
  },
  docTitle: { fontSize: 20, fontFamily: 'NotoSansJP-Bold', letterSpacing: 6 },
  issuedAt: { fontSize: 10 },
  headerGrid: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 20 },
  castName: { fontSize: 15, fontFamily: 'NotoSansJP-Bold' },
  periodNote: { fontSize: 10, color: '#555', marginTop: 6 },
  storeName: { fontSize: 10, fontFamily: 'NotoSansJP-Bold', textAlign: 'right' },
  totalRow: {
    flexDirection: 'row', alignItems: 'baseline', gap: 12,
    borderTopWidth: 1, borderTopColor: '#aaa', borderBottomWidth: 1, borderBottomColor: '#aaa',
    paddingVertical: 10, marginBottom: 4,
  },
  totalLabel: { fontSize: 12, fontFamily: 'NotoSansJP-Bold', width: 70 },
  totalAmount: { fontSize: 20, fontFamily: 'NotoSansJP-Bold' },
  taxNote: { fontSize: 9, color: '#555', marginBottom: 16 },
  summaryTable: { marginBottom: 8 },
  summaryRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: '#ccc',
  },
  // 小計・消費税は報酬明細（項目一覧）ではなく集計結果のため、視覚的に分離する
  subtotalBlock: { marginBottom: 8, paddingTop: 4 },
  subtotalRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingVertical: 3, fontSize: 10, color: '#555',
  },
  summaryFinalRow: {
    flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7,
    borderTopWidth: 1.5, borderTopColor: '#1a1a1a', borderBottomWidth: 1.5, borderBottomColor: '#1a1a1a',
    fontFamily: 'NotoSansJP-Bold', fontSize: 12, marginBottom: 20,
  },
  breakdownTitle: {
    fontSize: 10, fontFamily: 'NotoSansJP-Bold', borderBottomWidth: 1, borderBottomColor: '#ccc',
    paddingBottom: 4, marginBottom: 8,
  },
  tableHeadRow: {
    flexDirection: 'row', borderTopWidth: 1.5, borderTopColor: '#1a1a1a',
    borderBottomWidth: 1.5, borderBottomColor: '#1a1a1a', paddingVertical: 5,
  },
  tableRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#e8e8e8', paddingVertical: 4 },
  colDate: { width: '25%' },
  colPlatform: { width: '45%' },
  colAmount: { width: '30%', textAlign: 'right' },
  colDateWithFx: { width: '20%' },
  colPlatformWithFx: { width: '35%' },
  colAmountWithFx: { width: '25%', textAlign: 'right' },
  colFx: { width: '20%', textAlign: 'right', color: '#666' },
  footer: { fontSize: 9, color: '#555', paddingTop: 8, borderTopWidth: 1, borderTopColor: '#ccc', marginTop: 8 },
  bankBox: { borderWidth: 1.5, borderColor: '#1a1a1a', marginTop: 20 },
  bankHeaderCell: { padding: 6, borderBottomWidth: 1, borderColor: '#1a1a1a', fontSize: 10, fontFamily: 'NotoSansJP-Bold' },
  bankRow: { flexDirection: 'row', borderBottomWidth: 1, borderColor: '#1a1a1a' },
  bankRowLast: { flexDirection: 'row' },
  bankColBank: { width: '28%', padding: 6, borderRightWidth: 1, borderColor: '#1a1a1a', fontSize: 10 },
  bankColBranch: { width: '34%', padding: 6, borderRightWidth: 1, borderColor: '#1a1a1a', fontSize: 10 },
  bankColNumber: { width: '38%', padding: 6, fontSize: 10 },
})

export function NoticeDocument({ content, issuedAt }: { content: NoticeContent; issuedAt: string }) {
  ensureFont()
  const {
    castName, castRealName, storeName, from, to, salesRows, totalReward,
    bankName, bankBranch, bankAccountNumber, bankAccountHolder, headerText, footerText, fxVisible,
  } = content
  const periodLabel = `${format(new Date(`${from}T00:00:00`), 'yyyy年M月d日', { locale: ja })}〜${format(new Date(`${to}T00:00:00`), 'M月d日', { locale: ja })}`
  // fxVisibleは発行時点の店舗設定のスナップショット（店舗設定を後から変更しても過去の発行済み通知書は変わらない）。
  // 為替データが無い行しか無ければ、設定がONでも従来どおり列自体を出さない
  const hasFxRow = fxVisible && salesRows.some(s => s.fxRate != null)
  const { itemRows, subtotalRows, settlementRows } = buildNoticeSummaryRows(content)

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.titleRow}>
          <Text style={styles.docTitle}>支払通知書</Text>
          <Text style={styles.issuedAt}>発行日　{format(toJSTWallClock(issuedAt), 'yyyy年M月d日', { locale: ja })}</Text>
        </View>

        <View style={styles.headerGrid}>
          <View>
            <Text style={styles.castName}>{castRealName || castName} 様</Text>
            <Text style={styles.periodNote}>{periodLabel} のお支払い明細をお送りいたします。</Text>
            {headerText && <Text style={styles.periodNote}>{headerText}</Text>}
          </View>
          <Text style={styles.storeName}>{storeName}</Text>
        </View>

        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>お支払額</Text>
          <Text style={styles.totalAmount}>¥{totalReward.toLocaleString()}</Text>
        </View>
        <Text style={styles.taxNote}>※上記金額には消費税10%が含まれています。</Text>

        <View style={styles.summaryTable}>
          {itemRows.map((row, i) => (
            <View key={i} style={styles.summaryRow}><Text>{row.label}</Text><Text>{row.text}</Text></View>
          ))}
        </View>

        {subtotalRows.length > 0 && (
          <View style={styles.subtotalBlock}>
            {subtotalRows.map((row, i) => (
              <View key={i} style={styles.subtotalRow}><Text>{row.label}</Text><Text>{row.text}</Text></View>
            ))}
          </View>
        )}

        <View style={styles.summaryFinalRow}>
          <Text>今回お支払額</Text><Text>¥{totalReward.toLocaleString()}</Text>
        </View>

        {settlementRows.length > 0 && (
          <View style={styles.summaryTable} wrap={false}>
            <Text style={styles.breakdownTitle}>精算情報</Text>
            {settlementRows.map((row, i) => (
              <View key={i} style={styles.summaryRow}><Text>{row.label}</Text><Text>{row.text}</Text></View>
            ))}
          </View>
        )}

        <Text style={styles.breakdownTitle}>売上内訳（{periodLabel}）</Text>
        <View style={styles.tableHeadRow}>
          <Text style={hasFxRow ? styles.colDateWithFx : styles.colDate}>日付</Text>
          <Text style={hasFxRow ? styles.colPlatformWithFx : styles.colPlatform}>プラットフォーム</Text>
          <Text style={hasFxRow ? styles.colAmountWithFx : styles.colAmount}>金額</Text>
          {hasFxRow && <Text style={styles.colFx}>為替</Text>}
        </View>
        {salesRows.length === 0 && (
          <Text style={{ textAlign: 'center', color: '#888', paddingVertical: 16 }}>売上データがありません</Text>
        )}
        {salesRows.map((s, i) => (
          <View key={i} style={styles.tableRow} wrap={false}>
            <Text style={hasFxRow ? styles.colDateWithFx : styles.colDate}>{format(new Date(s.date), 'M/d(E)', { locale: ja })}</Text>
            <Text style={hasFxRow ? styles.colPlatformWithFx : styles.colPlatform}>
              {s.platformLabel}
              {s.isDailyPayment && (s.dailyPaymentAt
                ? `（日払い済み ${format(toJSTWallClock(s.dailyPaymentAt), 'M/d', { locale: ja })}）`
                : '（日払い済み）')}
            </Text>
            <Text style={hasFxRow ? styles.colAmountWithFx : styles.colAmount}>¥{s.rowTotal.toLocaleString()}</Text>
            {hasFxRow && (
              <Text style={styles.colFx}>
                {s.fxRate != null ? `¥${s.fxRate.toFixed(2)}/$${s.usdAmount != null ? ` ($${s.usdAmount.toFixed(2)})` : ''}` : '—'}
              </Text>
            )}
          </View>
        ))}
        {(bankName || bankBranch || bankAccountNumber || bankAccountHolder) && (
          <View style={styles.bankBox} wrap={false}>
            <Text style={styles.bankHeaderCell}>上記の御支払額総計を下記指定口座へ振込みます</Text>
            <View style={styles.bankRow}>
              <Text style={styles.bankColBank}>{bankName}</Text>
              <Text style={styles.bankColBranch}>{bankBranch}</Text>
              <Text style={styles.bankColNumber}>{bankAccountNumber}</Text>
            </View>
            <View style={styles.bankRowLast}>
              <Text style={styles.bankColBank}>{bankAccountHolder}</Text>
              <Text style={styles.bankColBranch}></Text>
              <Text style={styles.bankColNumber}></Text>
            </View>
          </View>
        )}

        <Text style={styles.footer}>{footerText || DEFAULT_NOTICE_FOOTER_TEXT}</Text>
      </Page>
    </Document>
  )
}
