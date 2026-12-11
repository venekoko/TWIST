(() => {
  "use strict";
  const $ = (s, root=document) => root.querySelector(s);
  const $$ = (s, root=document) => [...root.querySelectorAll(s)];
  const screens = ['home','mode','people','rules','mix','reveal','blind-result'];
  const SUPABASE_URL = 'https://imunfasnaxgevebudkgy.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_3kfWm3UYrudPhh9RkBRPFQ_o6t6uaGE';
  let organizerToken = null;
  let mode='place', names=[''], contacts=[{value:''}], restrictions=[], assignments={}, locked=new Set(), currentPerson=null;
  const storageKey='twist-session-v2';
  const BLIND_ENDPOINT = `${SUPABASE_URL}/functions/v1/twist-blind-draw`;

  function show(id){screens.forEach(s=>$('#'+s).classList.toggle('active',s===id));window.scrollTo({top:0,behavior:'smooth'});}
  function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2800)}
  function cleanName(v){return v.trim().replace(/\s+/g,' ')}
  function persist(){try{localStorage.setItem(storageKey,JSON.stringify({mode,names:names.map(cleanName),contacts,restrictions,assignments,locked:[...locked]}));}catch(e){}}

  function renderNames(){
    const list=$('#name-list');list.innerHTML='';
    names.forEach((name,i)=>{
      const row=document.createElement('div');row.className='participant-entry';
      const top=document.createElement('div');top.className='name-row';
      const index=document.createElement('span');index.className='name-index';index.textContent=String(i+1).padStart(2,'0');
      const input=document.createElement('input');input.type='text';input.maxLength=28;input.placeholder='Prénom';input.value=name;input.autocomplete='off';input.setAttribute('aria-label',`Prénom du participant ${i+1}`);input.addEventListener('input',()=>names[i]=input.value);
      const remove=document.createElement('button');remove.className='remove-name';remove.type='button';remove.textContent='×';remove.setAttribute('aria-label','Supprimer ce participant');remove.disabled=names.length===1;remove.style.opacity=names.length===1?'.25':'1';remove.addEventListener('click',()=>{names.splice(i,1);contacts.splice(i,1);renderNames()});
      top.append(index,input,remove);row.append(top);
      if(mode==='email'||mode==='blind'){
        const contactRow=document.createElement('div');contactRow.className='contact-row email-contact-row';
        const address=document.createElement('input');address.type='email';address.placeholder='Adresse e-mail';address.value=contacts[i]?.value||'';address.autocomplete='email';address.required=true;address.setAttribute('aria-label',`Adresse e-mail de ${name||'ce participant'}`);address.addEventListener('input',()=>contacts[i].value=address.value);
        contactRow.append(address);row.append(contactRow);
      }
      list.append(row);
    });
    $('#people-intro').textContent=mode==='blind'?'Ajoute le prénom et l’adresse e-mail de chaque participant. Choisis aussi ton prénom pour recevoir ton propre résultat.':mode==='email'?'Ajoute le prénom et l’adresse e-mail de chaque participant. Chacun recevra son secret directement dans sa boîte mail.':'Ajoute les prénoms des participants. Chacun découvrira son destinataire à tour de rôle sur cet appareil.';
    $('#organizer-choice').hidden = mode!=='blind';
    if(mode==='blind') updateOrganizerSelect();
  }
  function validPeople(){
    const cleaned=names.map(cleanName);
    if(cleaned.some(n=>!n))return 'Il manque un prénom. Complète chaque participant pour continuer.';
    if(new Set(cleaned.map(n=>n.toLocaleLowerCase('fr'))).size!==cleaned.length)return 'Deux personnes portent le même prénom. Ajoute une initiale pour les distinguer.';
    if(cleaned.length<2)return 'Il faut au moins 2 participants pour organiser le tirage.';
    if(mode==='email'||mode==='blind')for(let i=0;i<contacts.length;i++){const value=(contacts[i]?.value||'').trim();if(!value)return `Ajoute l’adresse e-mail de ${cleaned[i]}.`;if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))return `L’adresse e-mail de ${cleaned[i]} ne semble pas valide.`;}
    return '';
  }
  function updateOrganizerSelect(){
    const select=$('#organizer-select'),previous=select.value;
    select.innerHTML='';
    names.map(cleanName).forEach(n=>{const o=document.createElement('option');o.value=n;o.textContent=n;select.append(o)});
    if(names.map(cleanName).includes(previous))select.value=previous;
  }
  function updateSelects(){const a=$('#giver-select'),b=$('#receiver-select');a.innerHTML='';b.innerHTML='';names.map(cleanName).forEach(n=>{for(const s of [a,b]){const o=document.createElement('option');o.value=n;o.textContent=n;s.append(o)}})}
  function renderRules(){
    $('#rule-count').textContent=restrictions.length;const box=$('#rules-list');box.innerHTML='';
    if(!restrictions.length){box.innerHTML='<p class="empty-note">Aucune restriction pour le moment.</p>';return}
    restrictions.forEach((r,i)=>{const item=document.createElement('div');item.className='rule-item';const label=document.createElement('span');label.textContent=r.from+'  ↛  '+r.to;const del=document.createElement('button');del.textContent='×';del.setAttribute('aria-label','Supprimer la restriction');del.onclick=()=>{restrictions.splice(i,1);renderRules()};item.append(label,del);box.append(item)});
  }
  function addRule(){const from=$('#giver-select').value,to=$('#receiver-select').value;if(!from||!to)return;if(from===to){$('#rules-error').textContent='Cette association est déjà impossible : chacun ne peut pas se tirer soi-même !';return}if(restrictions.some(r=>r.from===from&&r.to===to)){toast('Cette restriction existe déjà.');return}restrictions.push({from,to});$('#rules-error').textContent='';renderRules()}
  function findMatching(){
    const people=names.map(cleanName),result={},order=[...people].sort(()=>Math.random()-.5);
    function solve(i,available){if(i===order.length)return true;const giver=order[i];const candidates=available.filter(x=>x!==giver&&!restrictions.some(r=>r.from===giver&&r.to===x)).sort(()=>Math.random()-.5);for(const receiver of candidates){result[giver]=receiver;const rest=available.filter(x=>x!==receiver);const remaining=order.slice(i+1);const possible=remaining.every(p=>rest.some(x=>x!==p&&!restrictions.some(r=>r.from===p&&r.to===x)));if(possible&&solve(i+1,rest))return true;delete result[giver]}return false}
    return solve(0,[...people])?result:null;
  }
  async function startMix(){
    $('#rules-error').textContent='';
    if(mode==='blind'){ await startBlindDraw(); return; }
    const assignment=findMatching();if(!assignment){$('#rules-error').textContent='Oups, ces restrictions ne permettent pas de créer un tirage. Essaie d’en retirer une.';return}
    assignments=assignment;locked=new Set();persist();show('mix');let ticks=0;const messages=['On mélange les prénoms…','On vérifie chaque association…','Les petites surprises sont prêtes !'];
    const interval=setInterval(()=>{$('#mix-status').textContent=messages[Math.min(ticks,messages.length-1)];ticks++;if(ticks>=messages.length){clearInterval(interval);if(mode==='email')renderEmailRecipients();else renderPlaceRecipients();show('reveal')}},780);
  }

  async function startBlindDraw(){
    const organizerName=$('#organizer-select').value;
    if(!organizerName){$('#rules-error').textContent='Choisis ton prénom dans la liste organisateur.';return}
    const entered=organizerToken||window.prompt('Code organisateur TWIST\n\nSaisis le code privé configuré dans les secrets Supabase. Il ne sera pas enregistré.');
    if(!entered){toast('Création annulée.');return}
    organizerToken=entered.trim();
    const siteUrl=window.location.href.split('?')[0];
    if(!/^https?:$/.test(window.location.protocol)){ $('#rules-error').textContent='Ouvre d’abord le site depuis son adresse Netlify publiée pour créer les liens secrets.';return; }
    show('mix');$('#mix-status').textContent='On mélange les prénoms et on prépare les liens secrets…';
    try{
      const payload={
        action:'create',
        organizerName,
        siteUrl,
        participants:names.map((name,i)=>({name:cleanName(name),email:(contacts[i]?.value||'').trim()})),
        restrictions
      };
      const response=await fetch(BLIND_ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json','apikey':SUPABASE_PUBLISHABLE_KEY,'x-twist-organizer-token':organizerToken},body:JSON.stringify(payload)});
      const result=await response.json().catch(()=>({}));
      if(response.status===401)organizerToken=null;
      if(!response.ok)throw new Error(result.error||'Impossible de créer les liens secrets.');
      renderBlindLinks(result);
      show('reveal');
    }catch(error){
      show('rules');
      $('#rules-error').textContent=error.message||'Une erreur est survenue pendant le tirage.';
    }
  }
  function renderBlindLinks(data){
    const grid=$('#participant-buttons');grid.classList.add('blind-links-grid');grid.innerHTML='';
    $('.reveal-head h2').innerHTML='Les secrets<br><span class="gradient-text">sont prêts.</span>';
    $('.reveal-head').style.display='';
    $('#reveal .section-copy').textContent='Copie chaque lien et envoie-le à la bonne personne depuis Gmail.';
    const note=$('.privacy-note');
    note.innerHTML='<span>🔐</span><div><strong>Un lien personnel pour chacun</strong><small>Chaque lien ne révèle que le résultat du participant auquel il appartient. Envoie-les avant de fermer cette page, car ils ne seront pas récupérables ensuite.</small></div>';
    const own=document.createElement('div');own.className='blind-organizer-result';
    const ownLabel=document.createElement('small');ownLabel.textContent='TON PROPRE DESTINATAIRE';
    const ownName=document.createElement('strong');ownName.textContent=data.organizerResult||'Non disponible';
    own.append(ownLabel,ownName);grid.append(own);
    const warning=document.createElement('div');warning.className='blind-warning';
    warning.textContent='Confidentialité : les résultats ne sont pas affichés dans cette liste. Mais comme tu copies toi-même les liens pour les envoyer, tu pourrais techniquement ouvrir ceux de tes amis. Pour une confidentialité absolue, il faudrait leur envoyer les liens directement depuis un service e-mail vérifié.';
    grid.append(warning);
    (data.links||[]).forEach(item=>{
      const card=document.createElement('div');card.className='blind-link-card';
      const name=document.createElement('strong');name.textContent=item.name;
      const email=document.createElement('small');email.textContent=item.email;
      const copy=document.createElement('button');copy.className='primary-button';copy.type='button';copy.textContent='Copier le lien secret';
      copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(item.url);copy.textContent='Lien copié ✓';}catch(e){window.prompt('Copie ce lien secret :',item.url)}});
      const mail=document.createElement('button');mail.type='button';mail.textContent='Préparer un e-mail dans Gmail';
      mail.addEventListener('click',()=>{const subject='Ton lien secret TWIST 🎁';const body=`Bonjour ${item.name} !\n\nTon tirage Secret Santa est prêt. Ouvre ton lien personnel pour découvrir à qui tu offres un cadeau :\n${item.url}\n\nGarde ton résultat secret ! ✨\n\nTWIST`;window.open('https://mail.google.com/mail/?view=cm&fs=1&to='+encodeURIComponent(item.email)+'&su='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body),'_blank','noopener')});
      card.append(name,email,copy,mail);grid.append(card);
    });
    $('#remaining').textContent=`${(data.links||[]).length} liens à envoyer`;
  }
  async function revealBlindToken(token){
    show('blind-result');
    $('#blind-greeting').textContent='On retrouve ton secret…';
    $('#blind-recipient').textContent='…';
    try{
      const response=await fetch(BLIND_ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json','apikey':SUPABASE_PUBLISHABLE_KEY},body:JSON.stringify({action:'reveal',token})});
      const result=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(result.error||'Ce lien est invalide ou a déjà été désactivé.');
      $('#blind-greeting').textContent=`Bonjour ${result.name} !`;
      $('#blind-recipient').textContent=result.recipient;
    }catch(error){
      $('#blind-greeting').textContent='Lien indisponible';
      $('#blind-copy').textContent='Ce lien ne fonctionne pas.';
      $('#blind-recipient').textContent='';
      $('#blind-error').textContent=error.message;
    }
  }

  function messageFor(giver){return `Bonjour ${giver} ! 🎁\n\nLe tirage TWIST a parlé : cette année, tu as le plaisir d’offrir un cadeau à ${assignments[giver]} !\n\nGarde bien cette jolie surprise secrète… et amuse-toi bien à préparer ton cadeau ! ✨\n\nÀ très vite !`}
  function renderEmailRecipients(){
    const grid=$('#participant-buttons');grid.classList.remove('blind-links-grid');grid.innerHTML='';
    names.map(cleanName).forEach((name,i)=>{const card=document.createElement('div');card.className='recipient-card';const who=document.createElement('div');who.className='recipient-name';who.textContent=name;const detail=document.createElement('div');detail.className='recipient-detail';detail.textContent=contacts[i].value;const button=document.createElement('button');button.className='primary-button send-button';button.type='button';button.textContent='Envoyer automatiquement';button.addEventListener('click',()=>sendEmail(name,contacts[i].value,button));const fallback=document.createElement('button');fallback.className='mail-fallback';fallback.type='button';fallback.textContent='Préparer dans Gmail';fallback.addEventListener('click',()=>{const subject='Ta surprise TWIST est prête !';const body=messageFor(name);const gmailUrl='https://mail.google.com/mail/?view=cm&fs=1&to='+encodeURIComponent(contacts[i].value)+'&su='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);window.open(gmailUrl,'_blank','noopener,noreferrer')});card.append(who,detail,button,fallback);grid.append(card)});
    $('.reveal-head h2').innerHTML='Les surprises<br><span class="gradient-text">s’envolent !</span>';
    $('.reveal-head').style.display='';$('.privacy-note strong').textContent='Un petit secret dans chaque boîte mail';$('.privacy-note small').textContent='Envoi automatique si Resend est prêt, ou préparation manuelle dans Gmail en secours.';
    $('#remaining').textContent=`${names.length} e-mails à envoyer`;
  }
  async function sendEmail(giver,email,button){
    if(!organizerToken){
      const entered=window.prompt('Code organisateur TWIST\n\nSaisis le code privé configuré dans les secrets Supabase. Il ne sera pas enregistré sur cet appareil.');
      if(!entered){toast('Envoi annulé.');return}
      organizerToken=entered.trim();
    }
    button.disabled=true;button.textContent='Envoi en cours…';
    try{
      const response=await fetch(`${SUPABASE_URL}/functions/v1/send-twist-email`,{method:'POST',headers:{'Content-Type':'application/json','apikey':SUPABASE_PUBLISHABLE_KEY,'x-twist-organizer-token':organizerToken},body:JSON.stringify({to:email,name:giver,recipient:assignments[giver]})});
      const result=await response.json().catch(()=>({}));if(response.status===401)organizerToken=null;if(!response.ok)throw new Error(result.error||'L’envoi n’a pas abouti.');
      button.textContent='E-mail envoyé ✓';button.classList.add('sent');toast(`Le secret de ${giver} a été envoyé !`);
      const left=$$('.send-button:not(.sent)').length;$('#remaining').textContent=left?`${left} e-mails restants`:'Tous les e-mails ont été envoyés !';
    }catch(error){button.disabled=false;button.textContent='Réessayer';toast(error.message||'Impossible d’envoyer cet e-mail.');}
  }
  function renderPlaceRecipients(){
    const grid=$('#participant-buttons');grid.classList.remove('blind-links-grid');grid.innerHTML='';
    names.map(cleanName).forEach(name=>{const isLocked=locked.has(name),button=document.createElement('button');button.className='person-button'+(isLocked?' locked':'');button.disabled=isLocked;const label=document.createElement('span');label.className='person-name';label.textContent=name;const state=document.createElement('span');state.className='person-state';state.textContent=isLocked?'🔒 Verrouillé':'Découvrir';button.append(label,state);if(!isLocked)button.addEventListener('click',()=>openReveal(name));grid.append(button)});
    $('.reveal-head h2').innerHTML='Les surprises<br><span class="gradient-text">s’envolent !</span>';
    $('.privacy-note strong').textContent='Prêts à faire plaisir ?';$('.privacy-note small').textContent='Passez l’appareil à chaque participant. Après sa découverte, son résultat sera verrouillé.';
    $('#remaining').textContent=`${names.length-locked.size} / ${names.length} résultats à découvrir`;
  }
  function openReveal(name){if(locked.has(name))return;currentPerson=name;$('#modal-title').textContent=assignments[name];const modal=$('#reveal-modal');modal.classList.add('open');modal.setAttribute('aria-hidden','false');$('#lock-result').focus()}
  function closeAndLock(){if(!currentPerson)return;locked.add(currentPerson);persist();currentPerson=null;const modal=$('#reveal-modal');modal.classList.remove('open');modal.setAttribute('aria-hidden','true');renderPlaceRecipients();toast('Résultat verrouillé. Merci de garder le secret !')}
  function restore(){try{const raw=localStorage.getItem(storageKey);if(!raw)return false;const saved=JSON.parse(raw);if(!saved||!saved.assignments||!Array.isArray(saved.names))return false;mode=saved.mode==='email'?'email':'place';names=saved.names;contacts=Array.isArray(saved.contacts)?saved.contacts:names.map(()=>({value:''}));restrictions=Array.isArray(saved.restrictions)?saved.restrictions:[];assignments=saved.assignments;locked=new Set(saved.locked||[]);renderNames();if(mode==='email')renderEmailRecipients();else renderPlaceRecipients();show('reveal');return true}catch(e){return false}}
  function reset(){try{localStorage.removeItem(storageKey)}catch(e){}mode='place';names=[''];contacts=[{value:''}];restrictions=[];assignments={};locked=new Set();currentPerson=null;renderNames();$('#people-error').textContent='';$('#rules-error').textContent='';const fill=$('.hold-fill');if(fill)fill.style.width='0%';show('home');toast('Un nouveau tirage tout neuf vous attend !')}
  function holdButton(button,callback){let start=0,done=false,raf=null;const fill=$('.hold-fill',button);const begin=e=>{if(e.type==='mousedown'&&e.button!==0)return;e.preventDefault();done=false;start=performance.now();fill.style.width='0%';const tick=()=>{const p=Math.min(1,(performance.now()-start)/1200);fill.style.width=(p*100)+'%';if(p>=1){done=true;cancelAnimationFrame(raf);callback()}else raf=requestAnimationFrame(tick)};raf=requestAnimationFrame(tick)};const end=()=>{cancelAnimationFrame(raf);if(!done)fill.style.width='0%'};button.addEventListener('pointerdown',begin);button.addEventListener('pointerup',end);button.addEventListener('pointercancel',end);button.addEventListener('pointerleave',end)}

  $('#add-name').addEventListener('click',()=>{names.push('');contacts.push({value:''});renderNames();const inputs=$$('input', $('#name-list'));inputs[inputs.length-1].focus()});
  $('#organizer-select').addEventListener('change',()=>{});
  $('#to-rules').addEventListener('click',()=>{const err=validPeople();$('#people-error').textContent=err;if(err)return;updateSelects();renderRules();show('rules')});
  $('#add-rule').addEventListener('click',addRule);$('#back-people').addEventListener('click',()=>show('people'));$('#people-back').addEventListener('click',()=>show('mode'));$('#mode-back').addEventListener('click',()=>show('home'));$('#launch').addEventListener('click',startMix);
  $$('.mode-card').forEach(card=>card.addEventListener('click',()=>{mode=card.dataset.mode;names=[''];contacts=[{value:''}];restrictions=[];assignments={};locked=new Set();renderNames();$('#people-error').textContent='';show('people')}));
  $('#lock-result').addEventListener('click',closeAndLock);$('#modal-close-x').addEventListener('click',closeAndLock);$('#reveal-modal').addEventListener('click',e=>{if(e.target.classList.contains('modal-backdrop'))closeAndLock()});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#reveal-modal').classList.contains('open'))closeAndLock()});
  $('#restart').addEventListener('click',reset);holdButton($('.hold-button'),()=>show('mode'));
  renderNames();
  const blindToken=new URLSearchParams(window.location.search).get('twist');
  if(blindToken) revealBlindToken(blindToken); else restore();
})();
