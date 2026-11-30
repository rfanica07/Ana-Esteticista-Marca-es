import {test} from 'node:test';
import assert from 'node:assert/strict';
import {financialControls} from '../booking-financials.js';
class Element {
 constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.value='';this.checked=false;this.disabled=false;this.textContent=''}
 append(...nodes){this.children.push(...nodes)}
 prepend(...nodes){this.children.unshift(...nodes)}
 setAttribute(k,v){this[k]=v}
 removeAttribute(k){delete this[k]}
 focus(){}
 reportValidity(){return true}
 requestSubmit(){this.pending=this.onsubmit({preventDefault(){}});return this.pending}
}
const walk=(root)=>[root,...root.children.flatMap(walk)];
function setup({deposit=0,percent=50,error=null,future=false}={}){
 globalThis.document={createElement:tag=>new Element(tag),createTextNode:text=>Object.assign(new Element('text'),{textContent:text})};
 const calls=[];let refreshes=0;
 const booking={id:'test',status:'confirmed',customer_name:'Teste',starts_at:future?'2099-01-01T10:00:00Z':'2026-01-01T10:00:00Z',booking_financials:{attendance:'unrecorded',service_total:22,deposit_amount:deposit,deposit_percent:percent,deposit_required:deposit>0,deposit_received_on:deposit?'2025-12-30':null,balance_amount:0,updated_at:'version'}};
 const root=financialControls(booking,{db:{rpc:async(name,args)=>{calls.push({name,args});return {error}}},onSaved:async()=>{refreshes++}});
 const nodes=walk(root),form=nodes.find(x=>x.tag==='form'),complete=nodes.find(x=>x.tag==='button'&&x.textContent==='✓ Compareceu / Serviço realizado'),attendance=nodes.find(x=>x['aria-label']==='Presença de Teste');
 const choose=method=>nodes.find(x=>x.tag==='button'&&x.textContent===(method==='cash'?'💶 Dinheiro':'📱 MB WAY')).onclick();
 return {root,nodes,form,complete,attendance,choose,calls,get refreshes(){return refreshes}};
}
test('one attendance click persists full payment and refreshes revenue, without a second save',async()=>{const s=setup();s.complete.onclick();assert.equal(s.calls.length,0);s.choose('cash');await s.form.pending;assert.equal(s.calls.length,1);assert.equal(s.calls[0].args.p_attendance,'attended');assert.equal(s.calls[0].args.p_balance_method,'cash');assert.equal(s.calls[0].args.p_paid_in_full,true);assert.equal(s.calls[0].args.p_balance_date,'2026-01-01');assert.equal(s.refreshes,1);assert.equal(s.form.dataset.financeDirty,'false');assert.equal(s.complete.disabled,true)});
test('changing attendance itself saves automatically and preserves the deposit',async()=>{const s=setup({deposit:11});s.attendance.value='attended';s.attendance.onchange();s.choose('mbway');await s.form.pending;assert.equal(s.calls[0].args.p_deposit_received,true);assert.equal(s.calls[0].args.p_balance_method,'mbway');assert.equal(s.calls[0].args.p_deposit_method,null);assert.equal(s.calls[0].args.p_deposit_date,'2025-12-30');assert.equal(s.calls[0].args.p_deposit_percent,50);assert.equal(s.calls[0].args.p_paid_in_full,true)});
test('failed save stays visible and retryable; never claims success',async()=>{const s=setup({error:{message:'Sem ligação'}});s.complete.onclick();assert.equal(s.calls.length,0);s.choose('cash');await s.form.pending;assert.equal(s.refreshes,0);assert.equal(s.complete.disabled,false);assert.equal(s.form.dataset.financeDirty,'true');assert.ok(s.nodes.some(x=>x.textContent==='Não foi possível guardar: Sem ligação'));assert.equal(s.nodes.find(x=>x.tag==='details').open,true)});
test('future attendance is unavailable and double clicks cannot duplicate writes',async()=>{assert.equal(setup({future:true}).complete.disabled,true);const s=setup();s.complete.onclick();s.complete.onclick();assert.equal(s.calls.length,0);s.choose('cash');await s.form.pending;assert.equal(s.calls.length,1)});

test('cancelling method choice never records attendance or a receipt',()=>{const s=setup();s.complete.onclick();s.nodes.find(x=>x.tag==='button'&&x.textContent==='Cancelar').onclick();assert.equal(s.calls.length,0);assert.equal(s.attendance.value,'unrecorded')});
test('fully prepaid service adds no final receipt and needs no final method',async()=>{const s=setup({deposit:22,percent:100});s.complete.onclick();await s.form.pending;assert.equal(s.calls.length,1);assert.equal(s.calls[0].args.p_deposit_percent,100);assert.equal(s.calls[0].args.p_balance_method,null)});
