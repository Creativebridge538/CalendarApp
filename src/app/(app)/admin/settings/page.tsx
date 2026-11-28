import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/current-user'
import { redirect } from 'next/navigation'
import { StoreSettings } from '@/components/settings/store-settings'
import { ShiftChecklistSettings } from '@/components/settings/shift-checklist-settings'
import { CastProfileFieldsSettings } from '@/components/settings/cast-profile-fields-settings'
import { PasswordChangeSettings } from '@/components/settings/password-change-settings'
import { LoginIdSettings } from '@/components/settings/login-id-settings'
import { NoticeTemplateSettings } from '@/components/settings/notice-template-settings'
import { NoticeItemTemplates } from '@/components/settings/notice-item-templates'

export default async function SettingsPage() {
  const supabase = await createClient()
  const { user, profile } = await getCurrentUser()
  if (!user) redirect('/login')
  if (profile?.role !== 'admin') redirect('/dashboard')

  const storeId = profile.store_id!

  const [{ data: store }, { data: settings }, { data: checklistItems }, { data: profileFields }, { data: noticeItemTemplates }] = await Promise.all([
    supabase.from('stores').select('*').eq('id', storeId).single(),
    supabase.from('store_settings').select('*').eq('store_id', storeId).single(),
    supabase.from('shift_checklist_items').select('*').eq('store_id', storeId).order('sort_order'),
    supabase.from('cast_profile_fields').select('*').eq('store_id', storeId).order('sort_order'),
    supabase.from('notice_item_templates').select('*').eq('store_id', storeId).order('sort_order'),
  ])

  return (
    <div className="p-6 space-y-6">
      <StoreSettings store={store} settings={settings} storeId={storeId} />
      <ShiftChecklistSettings items={checklistItems ?? []} storeId={storeId} />
      <CastProfileFieldsSettings fields={profileFields ?? []} storeId={storeId} />
      {/* 通知書・項目設定（旧 /admin/notice-template）をここに集約。既存の設定値・計算・表示ルールは変更しない */}
      <NoticeTemplateSettings
        settingsId={settings?.id ?? null} storeId={storeId}
        itemConfig={settings?.notice_item_config} headerText={settings?.notice_header_text ?? null}
        footerText={settings?.notice_footer_text ?? null} fxVisible={settings?.notice_fx_visible ?? true}
      />
      <NoticeItemTemplates templates={noticeItemTemplates ?? []} storeId={storeId} />
      <PasswordChangeSettings />
      <LoginIdSettings userId={user.id} initialLoginId={profile.login_id} />
    </div>
  )
}
