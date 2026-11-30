import {initPushHealth} from './push-health.js?v=20261125';
import {alternativeDateControls} from './alternative-date.js?v=20261130-combinations';
import {closedDayReason} from './closure-calendar.js?v=20261125';
import {createCustomerHistory} from './customer-history.js?v=20261124-private';
import {initRevenue} from './revenue.js?v=20261130-payment-methods';
import {financialControls} from './booking-financials.js?v=20261130-payment-methods';
import {initAppUpdates} from './admin-update.js?v=20261124-private';
import {initAgendaTools,rescheduleControls,refreshNotificationHealth} from './agenda-tools.js?v=20261125-closed';
import {db,bindLogin,recoveryLink,currentUser,message,registerWorker,enablePush,signOutDevice,devicePushState} from './backend.js?v=20261125-push-recovery';
import {appInvitationControls} from './app-invitation.js?v=20261122-invite';
import {followUpControls,followUpBookings,bookingStage,customerConfirmationControls} from './follow-up.js?v=20261130-combinations';
import {initManualBookings} from './admin-create.js?v=20261130-duration';
import {lisbonDay,hour,fullDate,internationalPhone,pendingBookings,dayBookings} from './agenda.js?v=20261124-day';
let authorized = false;
let pushHealth,staffUserId=null,cancelledRenderKey=null;
let agendaTools,manualBookings,revenue,customerHistory;
let request = 0;
let knownContactPhones=new Set();
let contactsLoaded=false;
let contactRenderKey=null;
let dailyRenderKey=null,pendingRenderKey=null,agendaDayRenderKey=null;
const $ = id => document.getElementById(id);
initAppUpdates();
const today = lisbonDay(new Date());
const requestedDay = new URLSearchParams(location.search).get('day');
let selectedDay = /^\d{4}-\d{2}-\d{2}$/.test(requestedDay || '') ? requestedDay : today;
$('calendarMonth').value = selectedDay.slice(0,7);
$('signOut').onclick = async () => {await signOutDevice();location.reload()};
function card(booking, showDay = false) {
 const article=document.createElement('article');
 const closure=new Date(booking.starts_at)>new Date()?closedDayReason(lisbonDay(booking.starts_at)):null;
 const title=document.createElement('h3');
 title.textContent=(showDay ? fullDate(booking.starts_at)+' · ' : '')+hour(booking.starts_at)+'–'+hour(booking.ends_at)+' · '+booking.customer_name;
 const details=document.createElement('p');
 details.textContent=(booking.services?.name || 'Serviço')+' · '+booking.phone;
 const state=document.createElement('p');
 state.className='status-badge status-'+booking.status;
 state.textContent=(booking.status_reason==='pending_expired'?'Prazo terminado':bookingStage(booking));
 const actions=document.createElement('div');actions.className='actions';
 const transitions=new Date(booking.starts_at)>new Date()?booking.status==='pending' ? [['confirmed','Confirmar'],['declined','Recusar']] : booking.status==='confirmed' ? [['cancelled','Cancelar']] : []:[];
 for(const [status,label] of transitions) {
  if(closure&&status==='confirmed')continue;
  const button=document.createElement('button');button.textContent=label;
  button.onclick=async()=>{
   if(['cancelled','declined'].includes(status)&&!confirm(label+' esta marcação? A cliente será avisada na app.'))return;
   for(const item of actions.querySelectorAll('button'))item.disabled=true;
   try {
    const {error}=await db.rpc('set_booking_status',{p_id:booking.id,p_status:status});
    if(error)throw error;
    await load();
    if(['cancelled','declined'].includes(status)){const box=$('cancelFollowUp');box.replaceChildren();const heading=document.createElement('h2');heading.textContent='Combinar outra data com '+booking.customer_name;const note=document.createElement('p');note.textContent='A marcação ficou '+(status==='cancelled'?'cancelada':'recusada')+'. Pode agora preparar outra data ou enviar esta mensagem.';const controls=alternativeDateControls(booking,{onNewBooking:next=>manualBookings.startFromBooking(next)});controls.open=true;const close=document.createElement('button');close.type='button';close.textContent='Fechar';close.onclick=()=>box.hidden=true;box.append(heading,note,controls,close);box.hidden=false;box.scrollIntoView({behavior:'smooth',block:'start'})}
   }catch(error){message('status',error.message);for(const item of actions.querySelectorAll('button'))item.disabled=false}
  };
  actions.append(button);
 }

 const phone=document.createElement('a');phone.href='tel:+'+internationalPhone(booking.phone);phone.textContent='Ligar';actions.append(phone);
 article.append(title,details,state,actions);
 if(closure){const warning=document.createElement('p');warning.className='closed-warning';warning.textContent='Dia encerrado: '+closure+'. '+(['pending','confirmed'].includes(booking.status)?'Reagende ou cancele esta marcação.':'Escolha outro dia para a nova marcação.');article.append(warning)}
 else if(booking.status==='confirmed'&&new Date(booking.starts_at)>new Date())article.append(customerConfirmationControls(booking,{db,onSaved:load}));
 if(booking.booking_source==='manual'&&(!booking.customer_id||booking.customer_id===staffUserId)){const hint=document.createElement('p');hint.className='muted';hint.textContent='Para avisos na app desta cliente, ligue a conta dela pelo email nos contactos. Também pode enviar mensagem pelo WhatsApp.';article.append(hint)}
 article.append(financialControls(booking,{db,onSaved:load}));
 if(customerHistory)article.append(customerHistory.controls(booking.phone));
 if(booking.status==='pending'&&booking.pending_expires_at){const deadline=document.createElement('p');deadline.className='muted';deadline.textContent='Confirmar até '+fullDate(booking.pending_expires_at)+' às '+hour(booking.pending_expires_at);article.append(deadline)}
 if(booking.rescheduled_at){const changed=document.createElement('p');changed.className='muted';changed.textContent='Horário alterado em '+fullDate(booking.rescheduled_at);article.append(changed)}
 if(['pending','confirmed'].includes(booking.status)&&new Date(booking.starts_at)>new Date())article.append(rescheduleControls({db,booking,onSaved:async day=>{selectDay(day)}}));
 if(!closure&&booking.status==='confirmed'&&new Date(booking.starts_at)>new Date())article.append(followUpControls(booking,{db,onSaved:load}));
 if(['pending','confirmed'].includes(booking.status)&&new Date(booking.starts_at)>new Date())article.append(appInvitationControls({name:booking.customer_name,phone:booking.phone}));
 if(new Date(booking.starts_at)>new Date())article.append(alternativeDateControls(booking,{onNewBooking:['cancelled','declined'].includes(booking.status)?next=>manualBookings.startFromBooking(next):undefined}));
 return article;
}
async function selectDay(day) {
 if(document.querySelector('[data-finance-dirty="true"],[data-history-dirty="true"]')&&!confirm('Há um registo por guardar. Mudar de dia e descartar essas alterações?'))return;
 for(const form of document.querySelectorAll('[data-finance-dirty],[data-history-dirty]')){form.dataset.financeDirty='false';form.dataset.historyDirty='false'};
 selectedDay=day;
 $('calendarMonth').value=day.slice(0,7);
 await load();$('dayAgenda').scrollIntoView({behavior:'smooth',block:'start'});
}
function renderMonth(bookings) {
 const month=$('calendarMonth').value;
 if(!/^\d{4}-\d{2}$/.test(month))return;
 const [year,number]=month.split('-').map(Number);
 const total=new Date(Date.UTC(year,number,0)).getUTCDate();
 const grid=$('calendarDays');grid.replaceChildren();
 const offset=(new Date(month+'-01T12:00:00Z').getUTCDay()+6)%7;
 for(let index=0;index<offset;index++)grid.append(document.createElement('span'));
 for(let day=1;day<=total;day++) {
  const key=month+'-'+String(day).padStart(2,'0');
  const active=bookings.filter(booking=>lisbonDay(booking.starts_at)===key&&['pending','confirmed'].includes(booking.status));
  const button=document.createElement('button');button.textContent=day+(active.length?' · '+active.length:'');
  button.setAttribute('aria-label',key+' · '+active.length+' marcações');
  button.setAttribute('aria-pressed',String(key===selectedDay));
  const closed=closedDayReason(key);if(closed){button.classList.add('closed-day');button.title=closed;button.setAttribute('aria-label',key+' · '+closed+' · '+active.length+' marcações')}
  if(active.length)button.classList.add('has-bookings');button.onclick=()=>selectDay(key);grid.append(button);
 }
}
async function loadContacts() {
 const {data,error}=await db.from('customer_contacts').select('name,phone,updated_at,customer_user_id').order('name').limit(1000);
 if(error){message('contactStatus','Não foi possível carregar os contactos.');return}
 manualBookings?.setContacts(data);
 knownContactPhones=new Set(data.map(item=>internationalPhone(item.phone)));contactsLoaded=true;
 const query=$('contactSearch').value.toLocaleLowerCase('pt-PT');
 const renderKey=JSON.stringify([query,data,customerHistory?.key]);
 if(renderKey===contactRenderKey)return;
 if(document.querySelector('[data-history-dirty="true"]'))return;
 contactRenderKey=renderKey;
 $('contacts').replaceChildren();
 for(const contact of data.filter(item=>(item.name+' '+item.phone).toLocaleLowerCase('pt-PT').includes(query))) {
  const row=document.createElement('p');const name=document.createElement('strong');name.textContent=contact.name+' · ';
  const phone=document.createElement('a');phone.textContent=contact.phone;phone.href='tel:+'+internationalPhone(contact.phone);
  row.append(name,phone);const entry=document.createElement('div');entry.className='contact-entry';const book=document.createElement('button');book.type='button';book.className='primary contact-booking';book.textContent='Fazer marcação';book.setAttribute('aria-label','Fazer marcação para '+contact.name);book.onclick=()=>{if(!manualBookings?.startForContact(contact))message('contactStatus','Aguarde que a marcação atual termine de guardar.')};const account=document.createElement('details');const summary=document.createElement('summary');summary.textContent=contact.customer_user_id?'✓ Conta da cliente ligada':'Ligar conta para receber notificações';
  const help=document.createElement('p');help.className='muted';help.textContent='Indique o email com que esta cliente entra na app. A ligação permite avisá-la das marcações e cancelamentos feitos pela Ana. As notificações precisam de estar ativadas no telemóvel da cliente.';
  const email=document.createElement('input');email.type='email';email.placeholder='Email da conta da cliente';email.required=true;email.setAttribute('aria-label','Email da conta de '+contact.name);
  const link=document.createElement('button');link.type='button';link.textContent='Ligar conta';const state=document.createElement('p');state.setAttribute('role','status');
  link.onclick=async()=>{if(!email.reportValidity())return;link.disabled=true;const {error}=await db.rpc('link_contact_account',{p_phone:contact.phone,p_email:email.value.trim()});if(error){state.textContent=error.message;link.disabled=false}else{state.textContent='Conta ligada. As próximas marcações e cancelamentos serão avisados na app.';summary.textContent='✓ Conta da cliente ligada';email.value='';contactRenderKey=null;await loadContacts()}};
  account.append(summary,help,email,link,state);entry.append(row,book,customerHistory.controls(contact.phone),account,appInvitationControls(contact));$('contacts').append(entry);
 }
 message('contactStatus',data.length+' contactos guardados. Números nacionais de 9 dígitos usam +351.');
}
async function loadMessageBookings(fields){
 const items=[];
 for(let offset=0;;offset+=1000){
  const {data,error}=await db.from('bookings').select(fields).order('starts_at').order('id').range(offset,offset+999);
  if(error)return {error};items.push(...data);if(data.length<1000)return {data:items,error:null};
 }
}
async function load() {
 if(!authorized)return;
 const current=++request;
 message('status','A consultar a agenda…');
 const day=selectedDay;
 const month=$('calendarMonth').value;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!/^\d{4}-\d{2}$/.test(month)){message('status','Escolha um dia e um mês válidos.');return}
 const monthStart=new Date(month+'-01T00:00:00Z');monthStart.setUTCDate(monthStart.getUTCDate()-1);
 const monthEnd=new Date(month+'-01T00:00:00Z');monthEnd.setUTCMonth(monthEnd.getUTCMonth()+1);monthEnd.setUTCDate(2);
 const fields='*,services(name,category),booking_financials(*)';
 const [daily,pending,monthly,profiles]=await Promise.all([
  loadMessageBookings(fields),
  db.from('bookings').select(fields).eq('status','pending').gte('starts_at',new Date().toISOString()).order('starts_at').limit(200),
  db.from('bookings').select('starts_at,status').gte('starts_at',monthStart.toISOString()).lt('starts_at',monthEnd.toISOString()).order('starts_at'),
  db.from('customer_private_profiles').select('phone,note,payment_policy,updated_at').order('phone').limit(1000)
 ]);
 if(current!==request)return;
 if(daily.error||pending.error||monthly.error||profiles.error){message('status','Não foi possível atualizar a agenda. Toque em Atualizar agenda.');return}
 const conflicts=daily.data.filter(b=>['pending','confirmed'].includes(b.status)&&new Date(b.starts_at)>new Date()&&closedDayReason(lisbonDay(b.starts_at)));
 $('closureConflicts').hidden=!conflicts.length;$('closureConflictList').replaceChildren();
 for(const booking of conflicts){const row=document.createElement('p');row.textContent=fullDate(booking.starts_at)+' · '+hour(booking.starts_at)+' · '+booking.customer_name+' · '+closedDayReason(lisbonDay(booking.starts_at))+' ';const button=document.createElement('button');button.type='button';button.textContent='Ver dia para reagendar';button.onclick=()=>selectDay(lisbonDay(booking.starts_at));row.append(button);$('closureConflictList').append(row)}
 customerHistory.setData(daily.data,profiles.data);
 const cancelled=daily.data.filter(b=>['cancelled','declined'].includes(b.status)&&new Date(b.starts_at)>new Date());
 const cancelledKey=JSON.stringify(cancelled);if(cancelledKey!==cancelledRenderKey&&!document.querySelector('[data-finance-dirty="true"],[data-history-dirty="true"]')){$('cancelledBookings').replaceChildren(...cancelled.map(b=>card(b,true)));$('cancelledCount').textContent=cancelled.length+' marcações · pode combinar outra data';cancelledRenderKey=cancelledKey;}
 const dayItems=dayBookings(daily.data,day);
 const dayKey=JSON.stringify([day,dayItems,customerHistory.key]);
 if(dayKey!==agendaDayRenderKey&&!document.querySelector('[data-finance-dirty="true"],[data-history-dirty="true"]')){
  $('dayBookings').replaceChildren(...dayItems.map(booking=>card(booking)));
  agendaDayRenderKey=dayKey;
 }
 $('dayAgendaTitle').textContent='📅 Agenda de '+fullDate(day+'T12:00:00Z');
 message('dayCount',dayItems.length+' '+(dayItems.length===1?'marcação':'marcações')+' · dia completo, por horário');
 $('dayEmpty').hidden=dayItems.length>0;
 $('dayEmpty').textContent=closedDayReason(day)?'Dia encerrado: '+closedDayReason(day)+'. Não há marcações.':'Não há marcações para este dia.';
 $('goToday').setAttribute('aria-pressed',String(day===lisbonDay(new Date())));
 const tomorrow=new Date(lisbonDay(new Date())+'T12:00:00Z');tomorrow.setUTCDate(tomorrow.getUTCDate()+1);
 $('goTomorrow').setAttribute('aria-pressed',String(day===lisbonDay(tomorrow)));
 const selected=daily.data;
 const visible=followUpBookings(selected,$('messageFilter').value);
 const dailyKey=JSON.stringify([day,visible,$('messageFilter').value,customerHistory.key]);
 if(dailyKey!==dailyRenderKey&&!document.querySelector('[data-finance-dirty="true"],[data-history-dirty="true"]')){$('bookings').replaceChildren(...visible.map(booking=>card(booking,true)));dailyRenderKey=dailyKey}
 message('count',visible.length+' '+({unsent:'mensagens por enviar',sent:'lembretes enviados · aguardam confirmação',confirmed:'presenças confirmadas',history:'marcações no histórico'})[$('messageFilter').value]);
 $('messageEmpty').hidden=visible.length>0;
 $('messageEmpty').textContent=({unsent:'Tudo em dia! Não há mensagens por enviar.',sent:'Não há lembretes a aguardar a confirmação da cliente.',confirmed:'Ainda não há presenças confirmadas para as próximas marcações.',history:'Ainda não há marcações no histórico.'})[$('messageFilter').value];
 const pendingItems=pendingBookings(pending.data);
 message('pendingCount',pendingItems.length ? pendingItems.length+' pedidos por confirmar' : 'Sem pedidos pendentes');
 const pendingKey=JSON.stringify([pendingItems,customerHistory.key]);
 if(pendingKey!==pendingRenderKey&&!document.querySelector('[data-finance-dirty="true"],[data-history-dirty="true"]')){$('pendingBookings').replaceChildren(...pendingItems.map(booking=>card(booking,true)));pendingRenderKey=pendingKey}
 renderMonth(monthly.data);
 message('status','Agenda atualizada. Consulte o dia no topo; as mensagens por enviar incluem todos os dias.');
 revenue?.invalidate();
 await Promise.all([loadContacts(),refreshNotificationHealth(db)]);
 const {data:requests,error:requestError}=await db.from('data_requests').select('id,request_type,details,created_at,status,user_id,requester_email').eq('status','pending').order('created_at');
 $('dataRequests').replaceChildren();
 if(requestError){$('dataRequests').textContent='Não foi possível consultar os pedidos sobre dados pessoais.';return}
 if(!requests.length)$('dataRequests').textContent='Sem pedidos pendentes.';
 for(const item of requests){
  const row=document.createElement('p');row.textContent=fullDate(item.created_at)+' · '+({access:'Acesso',correction:'Correção',deletion:'Apagamento'})[item.request_type]+' · '+(item.requester_email||item.user_id)+' · '+item.details;const button=document.createElement('button');button.textContent='Marcar como respondido';button.onclick=async()=>{button.disabled=true;const {error}=await db.rpc('complete_data_request',{p_id:item.id});if(error){message('status',error.message);button.disabled=false}else load()};row.append(button);$('dataRequests').append(row);
 }
}
$('calendarMonth').onchange=load;
 $('messageFilter').onchange=()=>{for(const button of document.querySelectorAll('[data-message-filter]'))button.setAttribute('aria-pressed',String(button.dataset.messageFilter===$('messageFilter').value));load()};
 for(const button of document.querySelectorAll('[data-message-filter]'))button.onclick=()=>{if(document.querySelector('[data-finance-dirty="true"],[data-history-dirty="true"]')&&!confirm('Há um registo por guardar. Mudar de lista e descartar essas alterações?'))return;for(const form of document.querySelectorAll('[data-finance-dirty],[data-history-dirty]')){form.dataset.financeDirty='false';form.dataset.historyDirty='false'};$('messageFilter').value=button.dataset.messageFilter;$('messageFilter').onchange()};
$('refresh').onclick=()=>{if(document.querySelector('[data-finance-dirty="true"],[data-history-dirty="true"]')&&!confirm('Há um registo por guardar. Atualizar a agenda e descartar essas alterações?'))return;for(const form of document.querySelectorAll('[data-finance-dirty],[data-history-dirty]')){form.dataset.financeDirty='false';form.dataset.historyDirty='false'};load()};
$('goRevenue').onclick=()=>{$('revenuePanel').open=true;$('revenuePanel').scrollIntoView({behavior:'smooth',block:'start'})};
$('contactSearch').oninput=loadContacts;
document.addEventListener('visibilitychange',()=>{if(!document.hidden)load()});
window.addEventListener('focus',()=>load());
navigator.serviceWorker?.addEventListener('message',event=>{if(event.data?.type==='booking-update')load()});
setInterval(()=>{if(authorized&&!document.hidden)load()},30000);
$('enablePush').onclick=async()=>{
 try{
  if(!authorized)throw Error('Entre primeiro na conta da Ana.');
  await enablePush({renew:true});await pushHealth?.refresh(true);message('devicePushState',await devicePushState());await refreshNotificationHealth(db);
  message('pushStatus','Este telemóvel está registado para receber os pedidos e o resumo diário da agenda.');
 }catch(e){message('pushStatus',e.message)}
};
if(!db){message('status','A base de dados ainda não está ligada. A agenda privada fica disponível após a configuração.');$('signIn').disabled=true}
else{
 bindLogin('email','status',()=>location.reload());
 const user=await currentUser();
 if(user&&!recoveryLink){const {data,error}=await db.from('staff').select('user_id').eq('user_id',user.id).maybeSingle();authorized=!!data&&!error;
 if(authorized){staffUserId=user.id;pushHealth=initPushHealth({db,root:$('adminPushHealth')});customerHistory=createCustomerHistory({db,onSaved:load});revenue=initRevenue({db});message('devicePushState',await devicePushState());$('login').hidden=true;$('agenda').hidden=false;registerWorker().catch(()=>{});manualBookings=await initManualBookings({db,getClosedReason:closedDayReason,getClientHistory:phone=>customerHistory.hint(phone),isKnownContact:phone=>contactsLoaded&&knownContactPhones.has(internationalPhone(phone)),onSaved:async(day,contact)=>{const isNew=contact.isNew;$('manualInvite').replaceChildren();if(isNew){$('manualInvite').append(appInvitationControls(contact,{open:true}));$('manualInvite').hidden=false}else $('manualInvite').hidden=true;selectedDay=day;$('calendarMonth').value=day.slice(0,7);await load()}});agendaTools=await initAgendaTools({db,onChanged:load,selectDay});await load()}else message('status','Esta conta não está autorizada a gerir a agenda.')}
}
