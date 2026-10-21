let KEY = "";
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const reasons = { harassment:"Assédio", fraud:"Fraude", discrimination:"Discriminação", unsafe:"Risco", off_platform:"Pagamento por fora", other:"Outro" };

function toast(msg, isError){
  const el = $("toast"); el.textContent = msg; el.classList.toggle("error", !!isError); el.classList.add("show");
  setTimeout(()=> el.classList.remove("show"), 3500);
}
async function api(method, path, body){
  const res = await fetch("/api/admin" + path, {
    method,
    headers: { "x-admin-key": KEY, ...(body ? { "content-type":"application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if(!res.ok){ let m = "Erro"; try{ m = (await res.json()).error; }catch(_){ /* */ } throw new Error(m); }
  return res;
}

async function viewFile(id){
  try{
    const res = await api("GET", "/uploads/" + id);
    const blob = await res.blob();
    window.open(URL.createObjectURL(blob), "_blank", "noopener");
  }catch(e){ toast(e.message, true); }
}

async function load(){
  const [idn, rep, dis, bgr] = await Promise.all([api("GET","/identity"), api("GET","/reports"), api("GET","/disputes"), api("GET","/background")]);
  const bgs = (await bgr.json()).submissions;
  $("admin-background").innerHTML = bgs.length ? bgs.map(s => `
    <div class="inbox-item" style="cursor:default;">
      <div class="who"><div class="name">${esc(s.name)}</div>
        <div class="preview"><button class="btn-link" data-file="${s.document_ref}">Ver certidão</button></div></div>
      <button class="btn btn-primary" data-bg="${s.id}" data-approve-bg="1">Aprovar</button>
      <button class="btn btn-ghost" data-bg="${s.id}" data-approve-bg="0">Recusar</button>
    </div>`).join("") : `<div class="inbox-empty">Nada pendente.</div>`;
  const ids = (await idn.json()).submissions;
  $("admin-identity").innerHTML = ids.length ? ids.map(s => `
    <div class="inbox-item" style="cursor:default;">
      <div class="who"><div class="name">${esc(s.name)} · ${esc(s.doc_type.toUpperCase())}</div>
        <div class="preview"><button class="btn-link" data-file="${s.document_ref}">Ver documento</button> · <button class="btn-link" data-file="${s.selfie_ref}">Ver selfie</button></div></div>
      <button class="btn btn-primary" data-id="${s.id}" data-approve="1">Aprovar</button>
      <button class="btn btn-ghost" data-id="${s.id}" data-approve="0">Recusar</button>
    </div>`).join("") : `<div class="inbox-empty">Nada pendente.</div>`;
  const reps = (await rep.json()).reports;
  $("admin-reports").innerHTML = reps.length ? reps.map(r => `
    <div class="inbox-item" style="cursor:default;">
      <div class="who"><div class="name">${esc(r.reported_name)} ${r.suspended ? "· <strong>suspenso</strong>" : ""}</div>
        <div class="preview">${esc(reasons[r.reason] || r.reason)} — ${esc(r.details || "sem detalhes")}</div></div>
      <button class="btn btn-ghost" data-report="${r.id}" data-suspend="true">Suspender</button>
      <button class="btn btn-ghost" data-report="${r.id}" data-suspend="false" data-dismiss="1">Arquivar e reativar</button>
    </div>`).join("") : `<div class="inbox-empty">Nenhuma denúncia aberta.</div>`;
  const ds = (await dis.json()).disputes;
  $("admin-disputes").innerHTML = ds.length ? ds.map(d => `
    <div class="inbox-item" style="cursor:default;">
      <div class="who"><div class="name">${esc(d.client_name)} × ${esc(d.pro_name)}</div>
        <div class="preview">${(d.price_cents/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})} retidos</div></div>
      <button class="btn btn-primary" data-settle="${d.id}" data-action="release">Liberar ao profissional</button>
      <button class="btn btn-ghost" data-settle="${d.id}" data-action="refund">Devolver ao cliente</button>
    </div>`).join("") : `<div class="inbox-empty">Nenhuma disputa aberta.</div>`;
}

document.addEventListener("click", async (e)=>{
  const t = e.target.closest("button"); if(!t) return;
  try{
    if(t.dataset.file){ await viewFile(t.dataset.file); return; }
    if(t.dataset.bg){ await api("POST", `/background/${t.dataset.bg}/decide`, { approve: t.dataset.approveBg === "1" }); toast("Feito."); await load(); }
    else if(t.dataset.approve !== undefined){ await api("POST", `/identity/${t.dataset.id}/decide`, { approve: t.dataset.approve === "1" }); toast("Feito."); await load(); }
    else if(t.dataset.report){
      await api("POST", `/reports/${t.dataset.report}/resolve`, { status: t.dataset.dismiss ? "dismissed" : "reviewed", suspend: t.dataset.suspend === "true" });
      toast("Feito."); await load();
    } else if(t.dataset.settle){
      if(!confirm("Confirmar esta decisão?")) return;
      await api("POST", `/payments/${t.dataset.settle}/settle`, { action: t.dataset.action }); toast("Feito."); await load();
    }
  }catch(err){ toast(err.message, true); }
});

$("btn-admin-enter").addEventListener("click", async ()=>{
  KEY = $("admin-key").value;
  try{
    await load();
    $("admin-login").style.display = "none"; $("admin-panel").style.display = "block";
  }catch(err){ $("err-admin").textContent = err.message; $("err-admin").classList.add("show"); KEY = ""; }
});
