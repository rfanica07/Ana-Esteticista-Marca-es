import {lisbonDay} from './agenda.js';
const methodLabel=value=>({cash:'Dinheiro',mbway:'MB WAY'})[value]||'Não identificado';
const money=value=>new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'}).format(value);
export function paymentAmounts(total,depositReceived,paidInFull,percent=50){
 const cents=Math.round(Number(total)*100);
 const deposit=depositReceived?Math.round(cents*percent/100):0;
 const balance=paidInFull?cents-deposit:0;
 return {deposit:deposit/100,balance:balance/100,received:(deposit+balance)/100,outstanding:(cents-deposit-balance)/100};
}
export const attendanceLabel=value=>({unrecorded:'Presença por registar',attended:'✓ Compareceu / Serviço realizado',no_show:'✕ Faltou'})[value]||'Presença por registar';
export function financialControls(booking,{db,onSaved}){
 const record=Array.isArray(booking.booking_financials)?booking.booking_financials[0]:booking.booking_financials;
 const container=document.createElement('section');container.className='booking-financial-controls';
 const root=document.createElement('details');root.className='booking-financials';container.append(root);
 const summary=document.createElement('summary');
 const received=Number(record?.deposit_amount||0)+Number(record?.balance_amount||0);
 const paid=record&&Number(record.service_total)>0&&received>=Number(record.service_total);
 summary.textContent='👤 Presença e pagamento · '+attendanceLabel(record?.attendance)+(paid?' · Pago':record?.deposit_amount>0?' · Sinal recebido':record?.deposit_required?' · '+(record.deposit_percent||50)+'% por receber':'');
 if(record?.deposit_amount>0)summary.textContent+=' · Sinal: '+methodLabel(record.deposit_method);
 if(record?.balance_amount>0)summary.textContent+=' · Pagamento: '+methodLabel(record.balance_method);
 root.append(summary);
 const form=document.createElement('form'),fields=document.createElement('fieldset');form.dataset.financeDirty='false';
 const input=(type,value='')=>{const item=document.createElement('input');item.type=type;item.value=value;return item};
 const label=(text,control)=>{const row=document.createElement('label');row.append(document.createTextNode(text),control);return row};
 const status=document.createElement('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 if(!record){status.textContent='Não foi possível carregar este registo. Atualize a agenda.';root.append(status);return container}
 const attendance=document.createElement('select');attendance.setAttribute('aria-label','Presença de '+booking.customer_name);
 for(const [value,text] of [['unrecorded','Por registar'],['attended','✓ Compareceu / Serviço realizado'],['no_show','✕ Faltou']]){const option=document.createElement('option');option.value=value;option.textContent=text;option.disabled=value!=='unrecorded'&&new Date(booking.starts_at)>new Date();attendance.append(option)}
 attendance.value=record.attendance;
 const total=input('number',record.service_total);total.min='0';total.step='0.01';total.required=true;
 const required=input('checkbox');required.checked=record.deposit_required;
 const percent=document.createElement('select');for(const value of ['50','100']){const option=document.createElement('option');option.value=value;option.textContent=value+'% antecipado';percent.append(option)}percent.value=String(record.deposit_percent||50);
 const deposit=input('checkbox');deposit.checked=Number(record.deposit_amount)>0;
 const full=input('checkbox');full.checked=paid;
 const today=lisbonDay(new Date());
 const depositDate=input('date',record.deposit_received_on||today);depositDate.max=today;
 const balanceDate=input('date',record.balance_received_on||today);balanceDate.max=today;
 const depositRow=label('Data em que recebeu o pagamento antecipado',depositDate),balanceRow=label('Data em que recebeu o restante pagamento',balanceDate);
 const methodSelect=(value,amount)=>{const select=document.createElement('select');for(const [id,text] of [['','Escolher método'],['cash','💶 Dinheiro'],['mbway','📱 MB WAY'],...(amount>0&&!value?[['unknown','Não identificado · registo anterior']]:[])]){const option=document.createElement('option');option.value=id;option.textContent=text;select.append(option)}select.value=value||(amount>0?'unknown':'');return select};
 const depositMethod=methodSelect(record.deposit_method,Number(record.deposit_amount)),balanceMethod=methodSelect(record.balance_method,Number(record.balance_amount));
 const depositMethodRow=label('Método do pagamento antecipado',depositMethod),balanceMethodRow=label('Método do pagamento final',balanceMethod);
 const preview=document.createElement('p');preview.className='payment-preview';preview.setAttribute('aria-live','polite');
 const hint=document.createElement('p');hint.className='muted';hint.textContent=record.price_source==='catalog_reference'?'Preço de referência do catálogo atual. Confirme o preço acordado nesta marcação antes de guardar.':'O preço desta marcação fica guardado, mesmo que o catálogo mude.';
 const notice=document.createElement('p');notice.className='muted';notice.textContent='Ao marcar Compareceu / Serviço realizado, o pagamento fica concluído automaticamente: apenas o restante se já recebeu sinal, ou o total se não recebeu. Uma falta mantém o sinal já recebido e não acrescenta pagamentos.';
 const refresh=()=>{if(deposit.checked)required.checked=true;depositRow.hidden=!deposit.checked;depositDate.required=deposit.checked;depositMethodRow.hidden=!deposit.checked;depositMethod.required=deposit.checked;balanceRow.hidden=!full.checked;balanceDate.required=full.checked;const balance=paymentAmounts(total.value,deposit.checked,full.checked,Number(percent.value)).balance;balanceMethodRow.hidden=balance<=0;balanceMethod.required=balance>0;const values=paymentAmounts(total.value,deposit.checked,full.checked,Number(percent.value));preview.textContent='Antecipado ('+percent.value+'%): '+money(paymentAmounts(total.value,true,false,Number(percent.value)).deposit)+' · Recebido: '+money(values.received)+' · Por receber: '+money(values.outstanding)};
 fields.append(label('Presença da cliente',attendance),label('Preço acordado (€)',total),hint,label('Exigir pagamento antecipado nesta marcação',required),label('Valor a pedir antecipadamente',percent),label('💶 Pagamento antecipado recebido',deposit),depositRow,depositMethodRow,label('✓ Pagamento total concluído',full),balanceRow,balanceMethodRow,preview,notice);
 const save=document.createElement('button');save.type='submit';save.className='primary';save.textContent='Guardar presença e pagamento';fields.append(save);form.append(fields);root.append(form);container.append(status);
 const quick=document.createElement('div');quick.className='actions';
 const complete=document.createElement('button');complete.type='button';complete.className='primary';complete.textContent=record.attendance==='attended'?'✓ Serviço realizado · Pago':'✓ Compareceu / Serviço realizado';
 const unavailable=new Date(booking.starts_at)>new Date()||booking.status!=='confirmed';complete.disabled=unavailable||record.attendance==='attended';
 quick.append(complete);container.prepend(quick);
 if(unavailable&&record.attendance!=='attended'){const explanation=document.createElement('p');explanation.className='muted';explanation.textContent=new Date(booking.starts_at)>new Date()?'Pode registar a presença a partir da hora da marcação.':'A presença não pode ser registada numa marcação cancelada, recusada ou por aceitar.';quick.append(explanation)}
 const methodChoice=document.createElement('section');methodChoice.className='payment-choice';methodChoice.hidden=true;methodChoice.setAttribute('aria-label','Escolher método de pagamento');
 const question=document.createElement('p'),choices=document.createElement('div');choices.className='actions';
 for(const [method,text] of [['cash','💶 Dinheiro'],['mbway','📱 MB WAY']]){const button=document.createElement('button');button.type='button';button.className='primary';button.textContent=text;button.onclick=()=>{balanceMethod.value=method;methodChoice.hidden=true;refresh();form.requestSubmit()};choices.append(button)}
 const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancelar';cancel.onclick=()=>{methodChoice.hidden=true;attendance.value=record.attendance;full.checked=paid;balanceMethod.value=record.balance_method||(Number(record.balance_amount)>0?'unknown':'');refresh();status.textContent='Presença não alterada.'};choices.append(cancel);methodChoice.append(question,choices);quick.append(methodChoice);
 attendance.onchange=()=>{if(attendance.value==='attended'){full.checked=true;balanceDate.value=record.balance_received_on||lisbonDay(new Date(booking.starts_at))}else if(record.attendance!=='attended'){full.checked=paid}refresh();form.dataset.financeDirty='true';
  const balance=paymentAmounts(total.value,deposit.checked,full.checked,Number(percent.value)).balance;
  if(attendance.value==='attended'&&balance>0){question.textContent='Como recebeu '+money(balance)+(deposit.checked?' que faltavam pagar?':' pelo serviço?');methodChoice.hidden=false;status.textContent='Escolha Dinheiro ou MB WAY para guardar a presença e o pagamento.';choices.children[0].focus();return}
  methodChoice.hidden=true;form.requestSubmit()
 };
 complete.onclick=()=>{attendance.value='attended';attendance.onchange()};
 form.oninput=()=>{form.dataset.financeDirty='true';refresh()};form.onchange=()=>{form.dataset.financeDirty='true';refresh()};
 let busy=false;
 form.onsubmit=async event=>{
  event.preventDefault();if(busy)return;root.open=true;if(!form.reportValidity()){root.open=true;status.textContent='Reveja os campos assinalados antes de guardar.';return}busy=true;complete.disabled=true;fields.disabled=true;root.setAttribute('aria-busy','true');status.textContent='A guardar…';
  try{
   const {error}=await db.rpc('save_booking_financials',{p_booking:booking.id,p_attendance:attendance.value,p_total:Number(total.value),p_deposit_required:required.checked,p_deposit_received:deposit.checked,p_deposit_date:deposit.checked?depositDate.value:null,p_paid_in_full:full.checked,p_balance_date:full.checked?balanceDate.value:null,p_version:record.updated_at,p_deposit_percent:Number(percent.value),p_deposit_method:deposit.checked&&depositMethod.value!=='unknown'?depositMethod.value||null:null,p_balance_method:full.checked&&balanceMethod.value!=='unknown'?balanceMethod.value||null:null});
   if(error)throw error;
   form.dataset.financeDirty='false';status.textContent=attendance.value==='attended'?'✓ Serviço realizado e pagamento guardados. Faturação atualizada.':'Presença e pagamento guardados.';try{await onSaved()}catch{status.textContent+=' Não foi possível atualizar o ecrã. Toque em Atualizar agenda.';complete.disabled=true;save.disabled=true}
  }catch(error){root.open=true;status.textContent='Não foi possível guardar: '+error.message;complete.disabled=unavailable||record.attendance==='attended'}
  finally{busy=false;fields.disabled=false;root.removeAttribute('aria-busy')}
 };
 refresh();return container;
}
