-- Keep historical receipts unidentified; never guess their payment method.
alter table public.booking_financials add column deposit_method text check(deposit_method in('cash','mbway')),
 add column balance_method text check(balance_method in('cash','mbway'));
alter table public.booking_payment_entries add column payment_method text check(payment_method in('cash','mbway'));
drop function public.save_booking_financials(uuid,text,numeric,boolean,boolean,date,boolean,date,timestamptz,integer);
create or replace function public.save_booking_financials(p_booking uuid,p_attendance text,p_total numeric,p_deposit_required boolean,p_deposit_received boolean,p_deposit_date date,p_paid_in_full boolean,p_balance_date date,p_version timestamptz,p_deposit_percent integer default 50,p_deposit_method text default null,p_balance_method text default null)
returns void language plpgsql security definer set search_path='' as $$
declare b public.bookings; old_record public.booking_financials; new_record public.booking_financials; deposit numeric; balance numeric; chosen_deposit_method text; chosen_balance_method text; today date:=(now() at time zone 'Europe/Lisbon')::date;
begin
 if auth.uid() is null or not exists(select 1 from public.staff where user_id=auth.uid()) then raise exception 'Acesso reservado à Ana.' using errcode='42501';end if;
 select * into b from public.bookings where id=p_booking for update;
 if not found then raise exception 'Marcação não encontrada.';end if;
 select * into old_record from public.booking_financials where booking_id=p_booking for update;
 if not found or p_version is null or old_record.updated_at<>p_version then raise exception 'O registo foi atualizado noutro ecrã. Atualize a agenda antes de guardar.';end if;
 if p_attendance is null or p_attendance not in('unrecorded','attended','no_show') then raise exception 'Escolha uma presença válida.';end if;
 if p_attendance<>'unrecorded' and b.starts_at>now() then raise exception 'A presença só pode ser registada a partir da hora da marcação.';end if;
 if p_attendance='attended' and b.status<>'confirmed' then raise exception 'Não pode registar presença numa marcação cancelada ou recusada.';end if;
 if p_total is null or p_total<0 or p_total<>round(p_total,2) then raise exception 'Indique um preço válido com até duas casas decimais.';end if;
 if p_deposit_required is null or p_deposit_received is null or p_paid_in_full is null then raise exception 'Reveja as opções de pagamento.';end if;
 if p_deposit_percent is null or p_deposit_percent not in(50,100) then raise exception 'Escolha metade ou a totalidade para o pagamento antecipado.';end if;
 deposit:=case when p_deposit_received then round(p_total*p_deposit_percent/100,2) else 0 end;
 balance:=case when p_paid_in_full then p_total-deposit else 0 end;
 if deposit>0 and (p_deposit_date is null or p_deposit_date>today) then raise exception 'Indique a data real do sinal, sem uma data futura.';end if;
 if balance>0 and (p_balance_date is null or p_balance_date>today) then raise exception 'Indique a data real do pagamento, sem uma data futura.';end if;
 if (p_deposit_method is not null and p_deposit_method not in('cash','mbway')) or (p_balance_method is not null and p_balance_method not in('cash','mbway')) then raise exception 'Escolha Dinheiro ou MB WAY.';end if;
 chosen_deposit_method:=case when deposit>0 then coalesce(p_deposit_method,old_record.deposit_method) end;
 chosen_balance_method:=case when balance>0 then coalesce(p_balance_method,old_record.balance_method) end;
 if deposit>0 and chosen_deposit_method is null and (deposit is distinct from old_record.deposit_amount or p_deposit_date is distinct from old_record.deposit_received_on) then raise exception 'Escolha Dinheiro ou MB WAY para o pagamento antecipado. Se necessário, atualize a app.';end if;
 if balance>0 and chosen_balance_method is null and (balance is distinct from old_record.balance_amount or p_balance_date is distinct from old_record.balance_received_on) then raise exception 'Escolha Dinheiro ou MB WAY para o pagamento final. Se necessário, atualize a app.';end if;
 update public.booking_financials set attendance=p_attendance,service_total=p_total,price_source='reviewed',deposit_required=p_deposit_required or p_deposit_received,deposit_percent=p_deposit_percent,
 deposit_amount=deposit,deposit_method=chosen_deposit_method,balance_method=chosen_balance_method,deposit_received_on=case when deposit>0 then p_deposit_date end,
 balance_amount=balance,balance_received_on=case when balance>0 then p_balance_date end,updated_at=clock_timestamp(),updated_by=auth.uid() where booking_id=p_booking returning * into new_record;
 if old_record.deposit_method is distinct from new_record.deposit_method or old_record.deposit_amount is distinct from new_record.deposit_amount or old_record.deposit_received_on is distinct from new_record.deposit_received_on then
 if old_record.deposit_amount>0 then insert into public.booking_payment_entries(booking_id,payment_part,amount,received_on,recorded_by,payment_method) values(p_booking,'deposit',-old_record.deposit_amount,old_record.deposit_received_on,auth.uid(),old_record.deposit_method);end if;
 if new_record.deposit_amount>0 then insert into public.booking_payment_entries(booking_id,payment_part,amount,received_on,recorded_by,payment_method) values(p_booking,'deposit',new_record.deposit_amount,new_record.deposit_received_on,auth.uid(),new_record.deposit_method);end if;
 end if;
 if old_record.balance_method is distinct from new_record.balance_method or old_record.balance_amount is distinct from new_record.balance_amount or old_record.balance_received_on is distinct from new_record.balance_received_on then
 if old_record.balance_amount>0 then insert into public.booking_payment_entries(booking_id,payment_part,amount,received_on,recorded_by,payment_method) values(p_booking,'balance',-old_record.balance_amount,old_record.balance_received_on,auth.uid(),old_record.balance_method);end if;
 if new_record.balance_amount>0 then insert into public.booking_payment_entries(booking_id,payment_part,amount,received_on,recorded_by,payment_method) values(p_booking,'balance',new_record.balance_amount,new_record.balance_received_on,auth.uid(),new_record.balance_method);end if;
 end if;
 insert into public.booking_financial_revisions(booking_id,previous_record,new_record,recorded_by) values(p_booking,to_jsonb(old_record),to_jsonb(new_record),auth.uid());
end;$$;
revoke all on function public.save_booking_financials(uuid,text,numeric,boolean,boolean,date,boolean,date,timestamptz,integer,text,text) from public,anon,authenticated;
grant execute on function public.save_booking_financials(uuid,text,numeric,boolean,boolean,date,boolean,date,timestamptz,integer,text,text) to authenticated;

notify pgrst,'reload schema';
