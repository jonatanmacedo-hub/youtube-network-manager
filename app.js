(() => {
  const cfg = window.APP_CONFIG || {};
  const configured = cfg.SUPABASE_URL && cfg.SUPABASE_KEY &&
    !cfg.SUPABASE_URL.includes("PEGA_AQUI") && !cfg.SUPABASE_KEY.includes("PEGA_AQUI");

  const $ = id => document.getElementById(id);
  const show = id => $(id).classList.remove("hidden");
  const hide = id => $(id).classList.add("hidden");
  const DAY_SHORT = ["Dom","Lun","Mar","Mié","Jue","Vie","Sáb"];
  const DAY_FULL = ["Domingo","Lunes","Martes","Miércoles","Jueves","Viernes","Sábado"];
  let sb, user = null, authMode = "login", realtime = null;
  let niches = [], channels = [], slots = [];
  let currentChannelId = null;
  let channelMonth = new Date(); channelMonth.setDate(1);
  let networkMonth = new Date(); networkMonth.setDate(1);
  let deferredInstall = null;

  const esc = s => String(s ?? "").replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
  const pad = n => String(n).padStart(2,"0");
  const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  const parseDate = s => { const [y,m,d]=s.split("-").map(Number); return new Date(y,m-1,d); };
  const sod = d => { const x=new Date(d); x.setHours(0,0,0,0); return x; };
  const diff = ds => Math.round((sod(parseDate(ds))-sod(new Date()))/86400000);
  const nicheById = id => niches.find(n=>n.id===id);
  const channelById = id => channels.find(c=>c.id===id);
  const rawStatus = (cid, ds) => slots.find(s=>s.channel_id===cid && s.publication_date===ds)?.status || "gray";

  function visualStatus(cid, ds) {
    const raw = rawStatus(cid, ds), d = diff(ds);
    if (raw === "green") return "green";
    if (d === 0) return "red";
    if (d === 1 && raw === "gray") return "warning";
    if (d < 0) return "expired";
    return raw;
  }
  const label = st => ({gray:"Próxima",warning:"Aviso mañana",red:"Urgente hoy",orange:"En edición",yellow:"Lista",green:"Programada",expired:"Caducada"})[st];

  function toast(msg, ms=2600) {
    $("toast").textContent = msg; show("toast");
    setTimeout(()=>hide("toast"), ms);
  }
  function syncing(on) {
    $("syncState").textContent = on ? "● Guardando…" : "● Sincronizado";
    $("syncState").style.color = on ? "#fed7aa" : "#86efac";
  }

  if (!configured) {
    show("setupView");
    return;
  }

  sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, {
    auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}
  });

  async function start() {
    const { data:{session} } = await sb.auth.getSession();
    if (session?.user) await enterApp(session.user); else showAuth();
    sb.auth.onAuthStateChange((_event, session)=>{
      if (!session?.user) { cleanupRealtime(); showAuth(); }
    });
  }

  function showAuth() {
    hide("setupView"); hide("appView"); show("authView");
  }

  async function enterApp(u) {
    user = u; hide("authView"); hide("setupView"); show("appView");
    $("accountEmail").textContent = user.email || "";
    await loadAll();
    subscribeRealtime();
    render();
  }

  async function loadAll() {
    syncing(true);
    const [nr,cr,sr] = await Promise.all([
      sb.from("niches").select("*").order("created_at"),
      sb.from("channels").select("*").order("created_at"),
      sb.from("publication_slots").select("*").order("publication_date")
    ]);
    const error = nr.error || cr.error || sr.error;
    if (error) { console.error(error); toast("Error cargando datos: "+error.message,5000); }
    niches = nr.data || []; channels = cr.data || []; slots = sr.data || [];
    syncing(false);
  }

  function cleanupRealtime() {
    if (realtime && sb) sb.removeChannel(realtime);
    realtime = null;
  }

  function subscribeRealtime() {
    cleanupRealtime();
    realtime = sb.channel("ynm-cloud-sync")
      .on("postgres_changes",{event:"*",schema:"public",table:"niches"},remoteRefresh)
      .on("postgres_changes",{event:"*",schema:"public",table:"channels"},remoteRefresh)
      .on("postgres_changes",{event:"*",schema:"public",table:"publication_slots"},remoteRefresh)
      .subscribe();
  }
  let refreshTimer;
  function remoteRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer=setTimeout(async()=>{ await loadAll(); render(); if($("channelDialog").open) renderChannelCalendar(); if($("networkDialog").open) renderNetworkCalendar(); },180);
  }

  function scheduledDates(c, fromDays=-8, count=18) {
    const out=[], base=sod(new Date()); base.setDate(base.getDate()+fromDays);
    for(let i=0;i<160 && out.length<count;i++){
      const d=new Date(base); d.setDate(base.getDate()+i);
      if((c.publish_days||[]).includes(d.getDay())) out.push(dateKey(d));
    }
    return out;
  }

  function overview() {
    const out=[];
    channels.filter(c=>!c.archived).forEach(c=>{
      scheduledDates(c).forEach(ds=>out.push({channel:c,date:ds,status:visualStatus(c.id,ds)}));
    });
    return out.sort((a,b)=>a.date.localeCompare(b.date));
  }

  function render() {
    const ov=overview();
    $("countToday").textContent=ov.filter(x=>x.status==="red").length;
    $("countTomorrow").textContent=ov.filter(x=>x.status==="warning").length;
    $("countEditing").textContent=ov.filter(x=>x.status==="orange").length;
    $("countReady").textContent=ov.filter(x=>x.status==="yellow").length;
    $("countDone").textContent=ov.filter(x=>x.status==="green").length;
    $("todayLabel").textContent=new Date().toLocaleDateString("es-ES",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
    $("networkStats").textContent=`${niches.length} nichos · ${channels.filter(c=>!c.archived).length} activos · ${channels.filter(c=>c.archived).length} archivados`;

    const priority=ov.filter(x=>x.status==="red"||x.status==="warning");
    $("priorityList").innerHTML=priority.length?priority.slice(0,30).map(x=>{
      const n=nicheById(x.channel.niche_id);
      return `<div class="priority">
        <div><strong>${esc(x.channel.name)}</strong><div class="channel-meta">${esc(n?.name||"Sin nicho")}</div></div>
        <span class="badge ${x.status}">${label(x.status)}</span>
        <strong>${parseDate(x.date).toLocaleDateString("es-ES",{weekday:"short",day:"2-digit",month:"short"})}</strong>
        <button class="primary open-calendar" data-id="${x.channel.id}" data-date="${x.date}">Abrir</button>
      </div>`;
    }).join(""):`<div class="empty">No hay urgencias para hoy ni publicaciones pendientes para mañana 🎉</div>`;

    renderNiches();
  }

  function renderNiches() {
    const q=$("searchInput").value.trim().toLowerCase();
    $("niches").innerHTML=niches.map(n=>{
      let cs=channels.filter(c=>c.niche_id===n.id);
      if(q) cs=cs.filter(c=>c.name.toLowerCase().includes(q)||n.name.toLowerCase().includes(q));
      if(q && !cs.length && !n.name.toLowerCase().includes(q)) return "";
      return `<div class="niche">
        <div class="niche-head"><strong>${esc(n.name)}</strong><span class="muted tiny">${cs.length} canal${cs.length===1?"":"es"}</span></div>
        <div class="niche-body">${cs.length?cs.map(channelCard).join(""):`<div class="empty">Sin canales.</div>`}</div>
      </div>`;
    }).join("") || `<div class="empty">No hay resultados.</div>`;
  }

  function channelCard(c) {
    const future=scheduledDates(c,0,4), next=future[0], st=next?visualStatus(c.id,next):"gray";
    return `<div class="channel ${c.archived?"archived":""}" data-channel="${c.id}">
      <div>
        <div class="channel-name">${esc(c.name)} ${c.archived?`<span class="badge gray">Archivado</span>`:""}</div>
        <div class="channel-meta">${c.archived?"Sin alertas · ":""}Publica: ${(c.publish_days||[]).map(d=>DAY_FULL[d]).join(", ")}</div>
        <div class="days">${(c.publish_days||[]).map(d=>`<span class="day">${DAY_SHORT[d]}</span>`).join("")}</div>
      </div>
      <div class="row">
        ${next&&!c.archived?`<span class="badge ${st}">${parseDate(next).toLocaleDateString("es-ES",{day:"2-digit",month:"short"})} · ${label(st)}</span>`:""}
        <button class="secondary edit-channel" data-id="${c.id}">Editar</button>
      </div>
    </div>`;
  }

  function calendarGrid(month, eventRenderer) {
    const y=month.getFullYear(),m=month.getMonth(),first=new Date(y,m,1),start=new Date(y,m,1-first.getDay()), cells=[];
    DAY_SHORT.forEach(h=>cells.push(`<div class="cal-head">${h}</div>`));
    for(let i=0;i<42;i++){
      const d=new Date(start); d.setDate(start.getDate()+i);
      cells.push(`<div class="cal-day ${d.getMonth()!==m?"out":""}"><div class="date">${d.getDate()}</div>${eventRenderer(d,dateKey(d))}</div>`);
    }
    return cells.join("");
  }

  function openChannel(id, focus) {
    currentChannelId=id;
    const c=channelById(id); if(!c)return;
    const d=focus?parseDate(focus):new Date();
    channelMonth=new Date(d.getFullYear(),d.getMonth(),1);
    $("channelTitle").textContent=c.name;
    $("channelMeta").textContent=`${nicheById(c.niche_id)?.name||"Sin nicho"} · ${(c.publish_days||[]).map(x=>DAY_FULL[x]).join(", ")}`;
    renderChannelCalendar(); $("channelDialog").showModal();
  }

  function renderChannelCalendar() {
    const c=channelById(currentChannelId); if(!c)return;
    $("channelMonthTitle").textContent=channelMonth.toLocaleDateString("es-ES",{month:"long",year:"numeric"});
    $("channelCalendar").innerHTML=calendarGrid(channelMonth,(d,ds)=>{
      if(!(c.publish_days||[]).includes(d.getDay()))return "";
      const st=visualStatus(c.id,ds);
      return `<button class="dot ${st} slot-dot" data-date="${ds}" title="${label(st)}">${d.getDate()}</button><div class="tiny muted" style="margin-top:4px">${label(st)}</div>`;
    });
  }

  async function cycleSlot(ds) {
    const cid=currentChannelId, current=rawStatus(cid,ds), order=["gray","orange","yellow","green"];
    const next=order[(order.indexOf(current)+1)%order.length];
    syncing(true);
    const existing=slots.find(s=>s.channel_id===cid&&s.publication_date===ds);
    let res;
    if(existing) {
      res=await sb.from("publication_slots").update({status:next,updated_at:new Date().toISOString()}).eq("id",existing.id);
    } else {
      res=await sb.from("publication_slots").insert({user_id:user.id,channel_id:cid,publication_date:ds,status:next});
    }
    if(res.error) toast("No se pudo guardar: "+res.error.message,4500);
    await loadAll(); render(); renderChannelCalendar();
  }

  function openNetwork() {
    networkMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1);
    renderNetworkCalendar(); $("networkDialog").showModal();
  }
  function renderNetworkCalendar() {
    $("networkMonthTitle").textContent=networkMonth.toLocaleDateString("es-ES",{month:"long",year:"numeric"});
    $("networkCalendar").innerHTML=calendarGrid(networkMonth,(d,ds)=>{
      return channels.filter(c=>!c.archived&&(c.publish_days||[]).includes(d.getDay())).map(c=>{
        const st=visualStatus(c.id,ds);
        return `<div class="event ${st} network-event" data-id="${c.id}" data-date="${ds}" title="${esc(c.name)} · ${label(st)}">${esc(c.name)} · ${label(st)}</div>`;
      }).join("");
    });
  }

  function renderAddFields() {
    if($("addType").value==="niche"){
      $("addFields").innerHTML=`<label>Nombre del nicho<input id="newNicheName" required placeholder="Ej. Música Gospel"></label>`;
    } else {
      $("addFields").innerHTML=`<label>Nombre del canal<input id="newChannelName" required></label>
      <label>Nicho<select id="newChannelNiche" required>${niches.map(n=>`<option value="${n.id}">${esc(n.name)}</option>`).join("")}</select></label>
      <label>Días de publicación<div class="weekdays">${[1,2,3,4,5,6,0].map(d=>`<label><input type="checkbox" name="newDay" value="${d}">${DAY_SHORT[d]}</label>`).join("")}</div></label>`;
    }
  }

  async function saveAdd(e) {
    e.preventDefault();
    syncing(true);
    let res;
    if($("addType").value==="niche"){
      res=await sb.from("niches").insert({user_id:user.id,name:$("newNicheName").value.trim()});
    } else {
      const days=[...document.querySelectorAll('input[name="newDay"]:checked')].map(x=>Number(x.value));
      if(!days.length){toast("Marca al menos un día.");syncing(false);return;}
      res=await sb.from("channels").insert({user_id:user.id,niche_id:$("newChannelNiche").value,name:$("newChannelName").value.trim(),publish_days:days,archived:false});
    }
    if(res.error) toast("Error: "+res.error.message,4500); else $("addDialog").close();
    await loadAll(); render();
  }

  function openEdit(id) {
    const c=channelById(id); if(!c)return;
    $("editId").value=c.id; $("editName").value=c.name;
    $("editNiche").innerHTML=niches.map(n=>`<option value="${n.id}" ${n.id===c.niche_id?"selected":""}>${esc(n.name)}</option>`).join("");
    $("editDays").innerHTML=[1,2,3,4,5,6,0].map(d=>`<label><input type="checkbox" name="editDay" value="${d}" ${(c.publish_days||[]).includes(d)?"checked":""}>${DAY_SHORT[d]}</label>`).join("");
    $("editArchived").checked=!!c.archived; $("editDialog").showModal();
  }

  async function saveEdit(e) {
    e.preventDefault();
    const days=[...document.querySelectorAll('input[name="editDay"]:checked')].map(x=>Number(x.value));
    if(!days.length){toast("Marca al menos un día.");return;}
    syncing(true);
    const {error}=await sb.from("channels").update({
      name:$("editName").value.trim(),niche_id:$("editNiche").value,publish_days:days,archived:$("editArchived").checked
    }).eq("id",$("editId").value);
    if(error)toast("Error: "+error.message,4500); else $("editDialog").close();
    await loadAll(); render();
    if($("channelDialog").open){$("channelDialog").close();}
  }

  async function deleteChannel() {
    const id=$("editId").value,c=channelById(id);
    if(!confirm(`¿Eliminar definitivamente "${c?.name||"este canal"}"?`))return;
    syncing(true);
    const {error}=await sb.from("channels").delete().eq("id",id);
    if(error)toast("Error: "+error.message,4500); else {$("editDialog").close(); if($("channelDialog").open)$("channelDialog").close();}
    await loadAll();render();
  }

  $("loginTab").onclick=()=>{authMode="login";$("loginTab").classList.add("active");$("signupTab").classList.remove("active");$("authSubmit").textContent="Entrar";};
  $("signupTab").onclick=()=>{authMode="signup";$("signupTab").classList.add("active");$("loginTab").classList.remove("active");$("authSubmit").textContent="Crear cuenta";};
  $("authForm").onsubmit=async e=>{
    e.preventDefault(); const email=$("authEmail").value.trim(),password=$("authPassword").value;
    $("authSubmit").disabled=true;
    const res=authMode==="login"?await sb.auth.signInWithPassword({email,password}):await sb.auth.signUp({email,password});
    $("authSubmit").disabled=false;
    if(res.error){toast(res.error.message,5000);return;}
    if(authMode==="signup"&&!res.data.session){toast("Cuenta creada. Revisa tu email para confirmar el registro.",5000);return;}
    if(res.data.user)await enterApp(res.data.user);
  };

  $("addBtn").onclick=()=>{renderAddFields();$("addDialog").showModal();};
  $("addType").onchange=renderAddFields; $("addForm").onsubmit=saveAdd;
  $("networkCalendarBtn").onclick=openNetwork;
  $("accountBtn").onclick=()=>$("accountDialog").showModal();
  $("logoutBtn").onclick=async()=>{await sb.auth.signOut();$("accountDialog").close();cleanupRealtime();showAuth();};
  $("searchInput").oninput=renderNiches;
  $("channelPrev").onclick=()=>{channelMonth=new Date(channelMonth.getFullYear(),channelMonth.getMonth()-1,1);renderChannelCalendar();};
  $("channelNext").onclick=()=>{channelMonth=new Date(channelMonth.getFullYear(),channelMonth.getMonth()+1,1);renderChannelCalendar();};
  $("networkPrev").onclick=()=>{networkMonth=new Date(networkMonth.getFullYear(),networkMonth.getMonth()-1,1);renderNetworkCalendar();};
  $("networkNext").onclick=()=>{networkMonth=new Date(networkMonth.getFullYear(),networkMonth.getMonth()+1,1);renderNetworkCalendar();};
  $("editCurrentChannel").onclick=()=>openEdit(currentChannelId); $("editForm").onsubmit=saveEdit; $("deleteChannel").onclick=deleteChannel;

  document.addEventListener("click",e=>{
    const close=e.target.closest("[data-close]"); if(close) $(close.dataset.close).close();
    const open=e.target.closest(".open-calendar"); if(open) openChannel(open.dataset.id,open.dataset.date);
    const edit=e.target.closest(".edit-channel"); if(edit){e.stopPropagation();openEdit(edit.dataset.id);}
    const ch=e.target.closest("[data-channel]"); if(ch&&!e.target.closest(".edit-channel"))openChannel(ch.dataset.channel);
    const dot=e.target.closest(".slot-dot"); if(dot)cycleSlot(dot.dataset.date);
    const ne=e.target.closest(".network-event"); if(ne)openChannel(ne.dataset.id,ne.dataset.date);
  });

  window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredInstall=e;show("installBtn");});
  $("installBtn").onclick=async()=>{if(!deferredInstall)return;deferredInstall.prompt();await deferredInstall.userChoice;deferredInstall=null;hide("installBtn");};
  if("serviceWorker" in navigator) window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(console.warn));

  start();
})();
