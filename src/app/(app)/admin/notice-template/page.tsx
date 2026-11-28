import { redirect } from 'next/navigation'

// 通知書・項目設定は店舗設定ページへ集約した。旧URL（ブックマーク・外部リンク）が
// 壊れないよう、このページ自体は廃止せず店舗設定への誘導のみを行う。
export default function NoticeTemplatePage() {
  redirect('/admin/settings')
}
