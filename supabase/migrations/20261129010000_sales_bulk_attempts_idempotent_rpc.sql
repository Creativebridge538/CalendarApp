-- まとめて登録（sales-input.tsx handleBulkSubmit）の恒久対応（§214設計）。
-- 通信結果が不明（status 0 / 5xx）のまま再送すると、元の送信が遅れて成立していた場合に
-- 同じ内容が2回INSERTされてしまう問題（例：¥77,777が2件）に対して、クライアント側の
-- 事前チェック（確認待ちロック・タブ間ロック）とは独立に、DB側でも「同じ送信試行
-- （attempt_id）は1回しか実際にはINSERTしない」ことを保証する。
--
-- 設計条件（台帳§214）：
-- 1) 同じattempt_idでの再送は、DBへの新規INSERTを行わず、既に確定した明細をそのまま返す
-- 2) 同じ店舗・同じ日付・同じ金額でも、別のattempt_id（＝利用者が新規入力した別の送信）は
--    通常どおり追加できる（内容の重複ではなくattempt_idの重複だけを防ぐ）
-- 3) 同じattempt_idで内容（明細）が変わっている場合は、どちらの内容を正とすべきか
--    サーバー側では判断できないため、黒魔術的に上書き・無視せず明示的に拒否する
-- 4) attempt_idの記録と明細の保存を同一トランザクション（＝1回のplpgsql関数呼び出し）に
--    まとめ、途中失敗時はattemptの記録自体も含めて丸ごとロールバックする
-- 5) 認可はsecurity definerで素通りするRLSの代わりに関数内で複製する（既存の
--    「sales: admin が同店舗を全操作」ポリシーと同じ条件）。p_store_idはクライアントの
--    自己申告ではなく、常にmy_store_id()（ログインユーザー自身の所属店舗）と一致することを
--    要求するため、他店舗のattempt_idを使っても別店舗の売上を取得・登録できない

create table public.sales_bulk_attempts (
  id             uuid primary key,
  store_id       uuid not null references public.stores(id) on delete cascade,
  created_by     uuid references public.users(id) on delete set null,
  payload_digest text not null,
  created_at     timestamptz not null default now()
);

create index idx_sales_bulk_attempts_store_id on public.sales_bulk_attempts(store_id);

-- このテーブルはsubmit_bulk_sales（security definer）からのみ読み書きする想定で、
-- クライアントからの直接アクセスは認めない（ポリシーを設けず、RLS有効のまま全拒否にする）
alter table public.sales_bulk_attempts enable row level security;

alter table public.sales
  add column bulk_attempt_id uuid references public.sales_bulk_attempts(id) on delete set null;

create index idx_sales_bulk_attempt_id on public.sales(bulk_attempt_id);

create or replace function public.submit_bulk_sales(
  p_attempt_id uuid,
  p_store_id   uuid,
  p_payloads   jsonb
)
returns setof public.sales
language plpgsql
security definer
set search_path = public
as $$
declare
  v_digest           text;
  v_existing_digest  text;
  v_inserted_attempt  int;
  v_row              jsonb;
begin
  if p_attempt_id is null or p_store_id is null then
    raise exception 'attempt_id and store_id are required';
  end if;
  if p_payloads is null or jsonb_typeof(p_payloads) <> 'array' or jsonb_array_length(p_payloads) = 0 then
    raise exception 'payloads must be a non-empty array';
  end if;

  -- 認可の複製（「sales: admin が同店舗を全操作」と同条件）。p_store_idは常に
  -- 呼び出し元ユーザー自身の所属店舗と一致しなければならない
  if my_role() <> 'admin' or my_store_id() is distinct from p_store_id then
    raise exception 'not authorized for store %', p_store_id;
  end if;

  -- jsonbは正規化された文字列表現を持つため、キー順・空白の違いに関わらず
  -- 同一内容なら同一ダイジェストになる
  v_digest := md5(p_payloads::text);

  -- attempt_idがまだ無ければこの呼び出しだけが挿入に成功する（on conflict do nothingは
  -- 行レベルでアトミック）。同時に同じattempt_idで呼ばれた場合、片方だけが「勝者」になり、
  -- もう片方は下のvia selectで勝者の確定済み結果を待って読む
  insert into public.sales_bulk_attempts (id, store_id, created_by, payload_digest)
  values (p_attempt_id, p_store_id, auth.uid(), v_digest)
  on conflict (id) do nothing;
  get diagnostics v_inserted_attempt = row_count;

  if v_inserted_attempt = 0 then
    -- 219節（Codex点検P2）：store_idで絞らずに検索すると、attempt_idが別店舗の既存attemptと
    -- 衝突した場合でも、その別店舗のdigestを読んでしまう。digestが偶然一致すれば
    -- 「0件成功」という誤った成功応答を返し、一致しなければ「別内容として処理済み」という
    -- 応答で、別店舗の内容を推測するオラクルになり得る。store_idも条件に含め、別店舗の
    -- attemptには一切触れずに即座に拒否する
    select payload_digest into v_existing_digest
      from public.sales_bulk_attempts
      where id = p_attempt_id and store_id = p_store_id;

    if v_existing_digest is null then
      -- ここに来るのは、他店舗のattempt_idと衝突した場合（my_store_id()チェックで
      -- 既に別店舗のp_store_idは拒否済みのため、別店舗側のattempt自体はこの関数経由では
      -- 作成されない。それでも衝突した場合は、内容を一切参照せずここで拒否する）
      raise exception 'attempt_id already used by another store';
    end if;

    if v_existing_digest <> v_digest then
      raise exception 'attempt_content_mismatch: この送信IDは既に別の内容で処理済みです';
    end if;

    -- 内容が一致する再送：新規INSERTは行わず、既に確定した明細をそのまま返す
    return query
      select * from public.sales
      where bulk_attempt_id = p_attempt_id and store_id = p_store_id;
    return;
  end if;

  -- このトランザクションが「勝者」。明細を1件ずつ挿入する（途中でエラーになった場合、
  -- plpgsql関数全体が1つの文として扱われるため、直前のattempt挿入も含めて丸ごと
  -- ロールバックされる＝「登録済み」の印だけが残ることはない）
  for v_row in select * from jsonb_array_elements(p_payloads)
  loop
    insert into public.sales (
      cast_id, store_id, date, platform, amount, sales_amount, raw_units,
      usd_amount, fx_rate_snapshot, is_daily_payment, rate_override,
      reward_rate_override, notes, worked_hours, bonus, deduction,
      custom_items, created_by, bulk_attempt_id
    ) values (
      (v_row->>'cast_id')::uuid,
      p_store_id,
      (v_row->>'date')::date,
      coalesce(v_row->>'platform', 'manual'),
      (v_row->>'amount')::numeric,
      (v_row->>'sales_amount')::numeric,
      (v_row->>'raw_units')::numeric,
      (v_row->>'usd_amount')::numeric,
      (v_row->>'fx_rate_snapshot')::numeric,
      coalesce((v_row->>'is_daily_payment')::boolean, false),
      (v_row->>'rate_override')::numeric,
      (v_row->>'reward_rate_override')::numeric,
      v_row->>'notes',
      (v_row->>'worked_hours')::numeric,
      coalesce((v_row->>'bonus')::numeric, 0),
      coalesce((v_row->>'deduction')::numeric, 0),
      coalesce(v_row->'custom_items', '[]'::jsonb),
      auth.uid(),
      p_attempt_id
    );
  end loop;

  return query
    select * from public.sales
    where bulk_attempt_id = p_attempt_id and store_id = p_store_id;
end;
$$;

revoke all on function public.submit_bulk_sales(uuid, uuid, jsonb) from public;
grant execute on function public.submit_bulk_sales(uuid, uuid, jsonb) to authenticated;
