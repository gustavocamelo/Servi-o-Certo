// ---------- Utilidades, API e sessão ----------
function esc(s){
  return String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
let toastTimer = null;
function toast(msg, isError){
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.toggle("error", !!isError);
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=> el.classList.remove("show"), isError ? 5200 : 3400);
}
function money(cents){
  return (cents/100).toLocaleString("pt-BR", { style:"currency", currency:"BRL" });
}
function fmtWhen(ms){
  const d = new Date(ms);
  return d.toLocaleDateString("pt-BR") + " às " + d.toLocaleTimeString("pt-BR", { hour:"2-digit", minute:"2-digit" });
}

class ApiError extends Error {
  constructor(status, message){ super(message); this.status = status; }
}
const API = {
  async call(method, path, body){
    let res;
    try{
      res = await fetch("/api" + path, {
        method,
        headers: body !== undefined ? { "content-type":"application/json" } : {},
        body: body !== undefined ? JSON.stringify(body) : undefined,
        credentials: "same-origin",
      });
    }catch(_){
      throw new ApiError(0, "Não consegui falar com o servidor. Abra o site pelo endereço do servidor (ex.: http://localhost:3000).");
    }
    let data = null;
    try{ data = await res.json(); }catch(_){ /* sem corpo */ }
    if(!res.ok) throw new ApiError(res.status, (data && data.error) || "Algo deu errado. Tente de novo.");
    return data;
  },
  get(path){ return API.call("GET", path); },
  post(path, body){ return API.call("POST", path, body ?? {}); },
  del(path, body){ return API.call("DELETE", path, body); },
  async upload(file, kind){
    let res;
    try{
      res = await fetch("/api/uploads" + (kind ? "?kind=" + encodeURIComponent(kind) : ""), { method:"POST", headers:{ "content-type": file.type }, body: file, credentials:"same-origin" });
    }catch(_){ throw new ApiError(0, "Não consegui falar com o servidor."); }
    let data = null; try{ data = await res.json(); }catch(_){ /* */ }
    if(!res.ok) throw new ApiError(res.status, (data && data.error) || "Não foi possível enviar o arquivo.");
    return data.uploadId;
  },
};

// Quem está logado agora: { id, role: "client"|"pro", name, email, emailVerified, identityStatus, ... } ou null
let session = null;

// ---------- Dados ----------
const categories = [
  {
    id:"pedreiro", icon:"🧱", name:"Pedreiro", featured:true,
    specialties:["Alvenaria","Reboco","Reforma","Piso","Telhado"],
    pros:[
      {name:"Antônio Souza", role:"Pedreiro geral", loc:"Vila Mariana, São Paulo", tags:["Alvenaria","Reforma"], rating:4.8, reviews:132, price:"R$ 120", unit:"/dia", review:"Levantou a parede do meu quintal em 2 dias, caprichoso e pontual."},
      {name:"Marcos Lima", role:"Especialista em reboco", loc:"Santo Amaro, São Paulo", tags:["Reboco","Alvenaria"], rating:4.6, reviews:87, price:"R$ 95", unit:"/dia", review:"Reboco liso, sem trinca até hoje. Recomendo demais."},
      {name:"Jorge Pereira", role:"Reformas em geral", loc:"Moema, São Paulo", tags:["Reforma","Piso"], rating:4.9, reviews:204, price:"R$ 150", unit:"/dia", review:"Trocou o piso da cozinha inteira em um fim de semana."},
      {name:"Carlos Nunes", role:"Telhados e coberturas", loc:"Tatuapé, São Paulo", tags:["Telhado"], rating:4.4, reviews:41, price:"R$ 180", unit:"/dia", review:"Resolveu um vazamento que 2 outros pedreiros não acharam."},
    ]
  },
  {
    id:"pintor", icon:"🎨", name:"Pintor", featured:true,
    specialties:["Residencial","Comercial","Textura/Grafiato","Fachada"],
    pros:[
      {name:"Eduardo Castro", role:"Pintor residencial", loc:"Pinheiros, São Paulo", tags:["Residencial"], rating:4.7, reviews:98, price:"R$ 110", unit:"/dia", review:"Pintou o apê inteiro em 3 dias, capricho no acabamento."},
      {name:"Renato Dias", role:"Fachadas e prédios", loc:"Ipiranga, São Paulo", tags:["Fachada","Comercial"], rating:4.5, reviews:63, price:"R$ 160", unit:"/dia", review:"Trabalho em altura com toda segurança, ficou impecável."},
      {name:"Wagner Melo", role:"Textura e efeitos", loc:"Vila Madalena, São Paulo", tags:["Textura/Grafiato","Residencial"], rating:4.9, reviews:141, price:"R$ 140", unit:"/dia", review:"Fez um grafiato lindo na sala, todo mundo pergunta quem fez."},
    ]
  },
  {
    id:"domestico", icon:"🧹", name:"Diarista", featured:true,
    specialties:["Diarista","Faxina pesada","Passadeira","Cozinheira(o)"],
    pros:[
      {name:"Maria Aparecida", role:"Diarista", loc:"Perdizes, São Paulo", tags:["Diarista"], rating:4.9, reviews:176, price:"R$ 150", unit:"/diária", review:"Super caprichosa, deixa a casa brilhando. Já é fixa aqui."},
      {name:"Selma Ribeiro", role:"Faxina pesada e organização", loc:"Lapa, São Paulo", tags:["Faxina pesada"], rating:4.6, reviews:54, price:"R$ 180", unit:"/diária", review:"Fez uma faxina pós-obra que salvou minha mudança."},
      {name:"Joana Ferreira", role:"Cozinheira e passadeira", loc:"Butantã, São Paulo", tags:["Cozinheira(o)","Passadeira"], rating:4.8, reviews:89, price:"R$ 140", unit:"/diária", review:"Comida caseira ótima e ainda deixa a roupa toda passada."},
    ]
  },
  {
    id:"mecanico", icon:"🔧", name:"Mecânico",
    specialties:["Motor","Elétrica","Suspensão/Freios","Ar-condicionado"],
    pros:[
      {name:"Paulo Henrique", role:"Mecânico geral", loc:"Mooca, São Paulo", tags:["Motor","Suspensão/Freios"], rating:4.7, reviews:112, price:"R$ 90", unit:"/hora", review:"Achou um problema no motor que outra oficina não viu."},
      {name:"Ricardo Tavares", role:"Elétrica automotiva", loc:"Santana, São Paulo", tags:["Elétrica"], rating:4.5, reviews:76, price:"R$ 100", unit:"/hora", review:"Resolveu um curto elétrico chato em menos de uma hora."},
      {name:"Diego Farias", role:"Ar-condicionado automotivo", loc:"Vila Prudente, São Paulo", tags:["Ar-condicionado"], rating:4.8, reviews:65, price:"R$ 85", unit:"/hora", review:"Recarregou o gás e o ar ficou geladíssimo de novo."},
    ]
  },
  {
    id:"eletricista", icon:"💡", name:"Eletricista", featured:true,
    specialties:["Residencial","Predial","Quadro de energia","Automação"],
    pros:[
      {name:"Sérgio Barbosa", role:"Eletricista residencial", loc:"Vila Mariana, São Paulo", tags:["Residencial"], rating:4.8, reviews:120, price:"R$ 100", unit:"/hora", review:"Resolveu um curto que dava choque na tomada da cozinha."},
      {name:"Nelson Costa", role:"Quadros e instalações prediais", loc:"Brás, São Paulo", tags:["Predial","Quadro de energia"], rating:4.6, reviews:74, price:"R$ 130", unit:"/hora", review:"Trocou o quadro de energia do prédio todo sem dor de cabeça."},
    ]
  },
  {
    id:"jardineiro", icon:"🌱", name:"Jardineiro",
    specialties:["Manutenção","Paisagismo","Poda de árvores","Grama sintética"],
    pros:[
      {name:"Osvaldo Martins", role:"Manutenção de jardim", loc:"Morumbi, São Paulo", tags:["Manutenção","Poda de árvores"], rating:4.7, reviews:59, price:"R$ 90", unit:"/dia", review:"Deixa o jardim impecável, vem toda quinzena."},
      {name:"Vanessa Oliveira", role:"Paisagismo", loc:"Alto de Pinheiros, São Paulo", tags:["Paisagismo"], rating:4.9, reviews:48, price:"R$ 220", unit:"/projeto", review:"Fez um projeto lindo pro quintal, super criativa."},
    ]
  },
  {
    id:"encanador", icon:"🚰", name:"Encanador",
    specialties:["Vazamentos","Instalação hidráulica","Caixa d'água","Desentupimento"],
    pros:[
      {name:"Luiz Fernando", role:"Encanador geral", loc:"Vila Prudente, São Paulo", tags:["Vazamentos","Desentupimento"], rating:4.7, reviews:101, price:"R$ 110", unit:"/hora", review:"Achou o vazamento escondido na parede rapidinho."},
    ]
  },
  {
    id:"chaveiro", icon:"🔑", name:"Chaveiro",
    specialties:["Fechadura residencial","Cofre","Chave codificada","Emergência 24h"],
    pros:[
      {name:"Adilson Rocha", role:"Chaveiro 24h", loc:"Centro, São Paulo", tags:["Emergência 24h","Fechadura residencial"], rating:4.9, reviews:143, price:"R$ 80", unit:"/atendimento", review:"Chegou em 20 minutos numa emergência às 23h."},
    ]
  },
  {
    id:"babá", icon:"🍼", name:"Babá",
    specialties:["Período integral","Meio período","Bebês","Crianças em idade escolar"],
    pros:[
      {name:"Camila Santos", role:"Babá período integral", loc:"Moema, São Paulo", tags:["Período integral","Bebês"], rating:4.9, reviews:67, price:"R$ 160", unit:"/diária", review:"Muito atenciosa e carinhosa com meu filho de 1 ano."},
    ]
  },
  {
    id:"marceneiro", icon:"🪚", name:"Marceneiro",
    specialties:["Móveis planejados","Reparo de móveis","Montagem de móveis","Restauração"],
    pros:[
      {name:"Waldir Nogueira", role:"Móveis planejados", loc:"Vila Leopoldina, São Paulo", tags:["Móveis planejados"], rating:4.8, reviews:74, price:"R$ 200", unit:"/dia", review:"Fez um closet sob medida que aproveitou cada centímetro do quarto."},
      {name:"Ivan Correia", role:"Montagem e reparo de móveis", loc:"Santana, São Paulo", tags:["Montagem de móveis","Reparo de móveis"], rating:4.6, reviews:58, price:"R$ 90", unit:"/atendimento", review:"Montou o guarda-roupa em menos de 2 horas, muito ágil."},
    ]
  },
  {
    id:"gesseiro", icon:"🏗️", name:"Gesseiro",
    specialties:["Forro de gesso","Sanca","Drywall","Rebaixamento de teto"],
    pros:[
      {name:"Amauri Teixeira", role:"Forro e sanca", loc:"Itaquera, São Paulo", tags:["Forro de gesso","Sanca"], rating:4.7, reviews:61, price:"R$ 95", unit:"/dia", review:"Fez a sanca com iluminação embutida, ficou show."},
      {name:"Douglas Pinto", role:"Drywall e rebaixamento", loc:"Freguesia do Ó, São Paulo", tags:["Drywall","Rebaixamento de teto"], rating:4.5, reviews:39, price:"R$ 110", unit:"/dia", review:"Dividiu a sala com parede de drywall bem rápido e sem sujeira."},
    ]
  },
  {
    id:"vidraceiro", icon:"🪟", name:"Vidraceiro",
    specialties:["Box de banheiro","Espelhos","Janelas e portas de vidro","Guarda-corpo de vidro","Vidros automotivos"],
    pros:[
      {name:"Reginaldo Lopes", role:"Box e espelhos", loc:"Vila Prudente, São Paulo", tags:["Box de banheiro","Espelhos"], rating:4.8, reviews:83, price:"R$ 350", unit:"/projeto", review:"Trocou o box do banheiro em uma manhã, vedação perfeita."},
      {name:"Anderson Vieira", role:"Janelas e guarda-corpo", loc:"Jabaquara, São Paulo", tags:["Janelas e portas de vidro","Guarda-corpo de vidro"], rating:4.6, reviews:45, price:"R$ 400", unit:"/projeto", review:"Instalou o guarda-corpo da varanda com muita segurança."},
    ]
  },
  {
    id:"serralheiro", icon:"⚙️", name:"Serralheiro",
    specialties:["Portões","Grades de proteção","Estruturas metálicas","Solda em geral"],
    pros:[
      {name:"Valdecir Souza", role:"Portões e grades", loc:"São Miguel Paulista, São Paulo", tags:["Portões","Grades de proteção"], rating:4.7, reviews:69, price:"R$ 280", unit:"/projeto", review:"Fez o portão novo da garagem, ficou robusto e bem acabado."},
      {name:"Ederson Batista", role:"Estruturas e solda", loc:"Cidade Ademar, São Paulo", tags:["Estruturas metálicas","Solda em geral"], rating:4.5, reviews:32, price:"R$ 130", unit:"/dia", review:"Soldou a estrutura da cobertura com muita precisão."},
    ]
  },
  {
    id:"impermeabilizacao", icon:"💧", name:"Impermeabilização",
    specialties:["Laje","Caixa d'água","Banheiro","Piscina"],
    pros:[
      {name:"Cleiton Araújo", role:"Impermeabilização de laje", loc:"Guaianases, São Paulo", tags:["Laje"], rating:4.7, reviews:52, price:"R$ 300", unit:"/projeto", review:"Resolveu a infiltração da laje que já durava 2 anos."},
      {name:"Gilberto Ramos", role:"Caixa d'água e banheiro", loc:"São Mateus, São Paulo", tags:["Caixa d'água","Banheiro"], rating:4.6, reviews:37, price:"R$ 220", unit:"/projeto", review:"Impermeabilizou a caixa d'água e nunca mais vazou."},
    ]
  },
  {
    id:"ar-condicionado", icon:"❄️", name:"Técnico de ar-condicionado",
    specialties:["Instalação","Manutenção","Limpeza","Recarga de gás"],
    pros:[
      {name:"Fabrício Nascimento", role:"Instalação de ar-condicionado", loc:"Vila Formosa, São Paulo", tags:["Instalação"], rating:4.8, reviews:97, price:"R$ 250", unit:"/instalação", review:"Instalou o split em menos de 3 horas, capricho no acabamento."},
      {name:"Marcelo Duarte", role:"Manutenção e limpeza", loc:"Penha, São Paulo", tags:["Manutenção","Limpeza"], rating:4.6, reviews:71, price:"R$ 130", unit:"/atendimento", review:"Fez a limpeza completa e o ar ficou muito mais gelado."},
    ]
  },
  {
    id:"tecnico-gas", icon:"🔥", name:"Técnico de gás",
    specialties:["Instalação de botijão","Encanamento de gás","Aquecedor a gás","Manutenção de fogão"],
    pros:[
      {name:"Rogério Cardoso", role:"Instalação e encanamento de gás", loc:"Vila Matilde, São Paulo", tags:["Instalação de botijão","Encanamento de gás"], rating:4.8, reviews:64, price:"R$ 120", unit:"/atendimento", review:"Fez toda a instalação seguindo as normas, muito seguro."},
      {name:"Elias Monteiro", role:"Aquecedor e fogão a gás", loc:"Cangaíba, São Paulo", tags:["Aquecedor a gás","Manutenção de fogão"], rating:4.5, reviews:41, price:"R$ 100", unit:"/atendimento", review:"Consertou o aquecedor que já tinha 3 anos sem funcionar direito."},
    ]
  },
  {
    id:"assistencia-eletrodomesticos", icon:"🔌", name:"Assistência técnica de eletrodomésticos",
    specialties:["Geladeira","Máquina de lavar","Fogão","Micro-ondas"],
    pros:[
      {name:"Ademir Farias", role:"Geladeira e máquina de lavar", loc:"Tucuruvi, São Paulo", tags:["Geladeira","Máquina de lavar"], rating:4.7, reviews:88, price:"R$ 110", unit:"/atendimento", review:"Trocou a peça da geladeira no mesmo dia, voltou a gelar direitinho."},
      {name:"Silvio Andrade", role:"Fogão e micro-ondas", loc:"Vila Guilherme, São Paulo", tags:["Fogão","Micro-ondas"], rating:4.4, reviews:29, price:"R$ 80", unit:"/atendimento", review:"Achou o defeito do fogão rapidinho e já resolveu na hora."},
    ]
  },
  {
    id:"passadeira", icon:"👕", name:"Passadeira",
    specialties:["Passar roupa avulsa","Passar roupa semanal","Camisas sociais","Roupa de cama"],
    pros:[
      {name:"Aparecida Souza", role:"Passadeira avulsa e semanal", loc:"Vila Formosa, São Paulo", tags:["Passar roupa avulsa","Passar roupa semanal"], rating:4.9, reviews:102, price:"R$ 70", unit:"/diária", review:"Deixa as camisas impecáveis, parece que saíram da loja."},
      {name:"Rosana Lima", role:"Roupa de cama e camisas sociais", loc:"Mooca, São Paulo", tags:["Camisas sociais","Roupa de cama"], rating:4.7, reviews:54, price:"R$ 65", unit:"/diária", review:"Cuida das roupas sociais do meu marido toda semana, sem uma ruga."},
    ]
  },
  {
    id:"personal-organizer", icon:"📦", name:"Personal organizer",
    specialties:["Organização de armários","Organização de mudança","Organização de cozinha","Consultoria de espaço"],
    pros:[
      {name:"Fernanda Rocha", role:"Organização de armários e cozinha", loc:"Perdizes, São Paulo", tags:["Organização de armários","Organização de cozinha"], rating:4.9, reviews:47, price:"R$ 180", unit:"/dia", review:"Organizou meu closet e até hoje consigo manter do jeito que ela deixou."},
      {name:"Patrícia Gomes", role:"Organização de mudança", loc:"Jardins, São Paulo", tags:["Organização de mudança","Consultoria de espaço"], rating:4.8, reviews:33, price:"R$ 220", unit:"/dia", review:"Organizou toda a mudança, chegou no apê novo e já estava tudo no lugar."},
    ]
  },
  {
    id:"lavagem-estofados", icon:"🛋️", name:"Lavagem de estofados e tapetes",
    specialties:["Sofá","Tapetes","Colchão","Cadeiras estofadas"],
    pros:[
      {name:"Josué Martins", role:"Lavagem de sofá e tapetes", loc:"Vila Sônia, São Paulo", tags:["Sofá","Tapetes"], rating:4.7, reviews:76, price:"R$ 150", unit:"/atendimento", review:"O sofá voltou a cheirar novo e as manchas antigas sumiram."},
      {name:"Cristiano Alves", role:"Colchão e cadeiras", loc:"Campo Belo, São Paulo", tags:["Colchão","Cadeiras estofadas"], rating:4.5, reviews:28, price:"R$ 120", unit:"/atendimento", review:"Higienizou o colchão do bebê com produto próprio, ficou tranquilo."},
    ]
  },
  {
    id:"controle-pragas", icon:"🐜", name:"Controle de pragas",
    specialties:["Baratas","Cupim","Ratos","Formigas"],
    pros:[
      {name:"Wellington Reis", role:"Dedetização geral", loc:"Vila Carrão, São Paulo", tags:["Baratas","Formigas"], rating:4.8, reviews:91, price:"R$ 160", unit:"/atendimento", review:"Resolveu o problema de baratas do prédio inteiro em uma visita."},
      {name:"Alessandro Freitas", role:"Cupim e roedores", loc:"São Miguel Paulista, São Paulo", tags:["Cupim","Ratos"], rating:4.6, reviews:44, price:"R$ 190", unit:"/atendimento", review:"Fez o tratamento anti-cupim e ainda deu garantia de um ano."},
    ]
  },
  {
    id:"funilaria-pintura", icon:"🚗", name:"Funilaria e pintura automotiva",
    specialties:["Reparo de amassados","Pintura completa","Polimento","Troca de para-choque"],
    pros:[
      {name:"Rodrigo Cunha", role:"Funilaria e amassados", loc:"Ipiranga, São Paulo", tags:["Reparo de amassados","Troca de para-choque"], rating:4.7, reviews:68, price:"R$ 300", unit:"/serviço", review:"Tirou o amassado da porta e ficou impossível notar que teve batida."},
      {name:"Leandro Moraes", role:"Pintura automotiva", loc:"Sacomã, São Paulo", tags:["Pintura completa","Polimento"], rating:4.6, reviews:51, price:"R$ 800", unit:"/pintura completa", review:"Pintou o carro inteiro com uma cor bem parecida com a original."},
    ]
  },
  {
    id:"auto-eletrica", icon:"🔋", name:"Auto elétrica",
    specialties:["Bateria e alternador","Injeção eletrônica","Ar-condicionado automotivo","Central multimídia","Alarme automotivo","Som automotivo","Insulfilm"],
    pros:[
      {name:"Vinícius Teles", role:"Bateria e alternador", loc:"Vila Prudente, São Paulo", tags:["Bateria e alternador"], rating:4.7, reviews:73, price:"R$ 90", unit:"/hora", review:"Trocou o alternador rápido, o carro nunca mais deu problema pra ligar."},
      {name:"Anderson Melo", role:"Injeção eletrônica", loc:"Vila Matilde, São Paulo", tags:["Injeção eletrônica","Central multimídia"], rating:4.5, reviews:38, price:"R$ 110", unit:"/hora", review:"Achou a falha na injeção que 2 outras oficinas não encontraram."},
      {name:"Marcos Vinícius Ramos", role:"Som, alarme e insulfilm", loc:"Tatuapé, São Paulo", tags:["Alarme automotivo","Som automotivo","Insulfilm"], rating:4.6, reviews:47, price:"R$ 150", unit:"/serviço", review:"Instalou o insulfilm e o alarme no mesmo dia, ficou tudo muito bem feito."},
    ]
  },
  {
    id:"estetica-automotiva", icon:"🧽", name:"Estética automotiva",
    specialties:["Lavagem completa","Higienização interna","Polimento e cera","Vitrificação de pintura"],
    pros:[
      {name:"Thiago Barros", role:"Lavagem e higienização", loc:"Moema, São Paulo", tags:["Lavagem completa","Higienização interna"], rating:4.8, reviews:112, price:"R$ 90", unit:"/serviço", review:"O carro ficou impecável por dentro, parecia zero km."},
      {name:"Bruno Cavalcante", role:"Polimento e vitrificação", loc:"Brooklin, São Paulo", tags:["Polimento e cera","Vitrificação de pintura"], rating:4.9, reviews:64, price:"R$ 350", unit:"/serviço", review:"A vitrificação deixou a pintura brilhando muito mais que antes."},
    ]
  },
  {
    id:"cabeleireiro", icon:"💇", name:"Cabeleireiro(a) e barbeiro(a)",
    specialties:["Corte feminino","Corte masculino","Coloração","Barba"],
    pros:[
      {name:"Juliana Prado", role:"Corte e coloração feminina", loc:"Vila Mariana, São Paulo", tags:["Corte feminino","Coloração"], rating:4.9, reviews:134, price:"R$ 120", unit:"/atendimento", review:"Fez a coloração em casa e ficou exatamente como eu queria."},
      {name:"Diego Barros", role:"Corte e barba a domicílio", loc:"Pinheiros, São Paulo", tags:["Corte masculino","Barba"], rating:4.7, reviews:98, price:"R$ 60", unit:"/atendimento", review:"Vem em casa toda quinzena, corte sempre no capricho."},
    ]
  },
  {
    id:"manicure", icon:"💅", name:"Manicure e pedicure",
    specialties:["Manicure","Pedicure","Unha em gel","Esmaltação em gel"],
    pros:[
      {name:"Tatiane Souza", role:"Manicure e pedicure a domicílio", loc:"Saúde, São Paulo", tags:["Manicure","Pedicure"], rating:4.9, reviews:156, price:"R$ 50", unit:"/atendimento", review:"Super pontual e caprichosa, já é fixa toda semana aqui em casa."},
      {name:"Bianca Ferreira", role:"Unha em gel", loc:"Vila Olímpia, São Paulo", tags:["Unha em gel","Esmaltação em gel"], rating:4.8, reviews:87, price:"R$ 90", unit:"/atendimento", review:"A unha em gel dura mais de 3 semanas sem lascar."},
    ]
  },
  {
    id:"massoterapeuta", icon:"💆", name:"Massoterapeuta",
    specialties:["Massagem relaxante","Massagem terapêutica","Drenagem linfática","Quick massage"],
    pros:[
      {name:"Adriana Melo", role:"Massagem relaxante e terapêutica", loc:"Higienópolis, São Paulo", tags:["Massagem relaxante","Massagem terapêutica"], rating:4.9, reviews:71, price:"R$ 130", unit:"/sessão", review:"Aliviou uma dor nas costas que eu tinha há meses."},
      {name:"Simone Cardoso", role:"Drenagem linfática", loc:"Tatuapé, São Paulo", tags:["Drenagem linfática","Quick massage"], rating:4.7, reviews:49, price:"R$ 110", unit:"/sessão", review:"Fiz um pacote de drenagem pós-parto e o resultado foi ótimo."},
    ]
  },
  {
    id:"personal-trainer", icon:"🏋️", name:"Personal trainer",
    specialties:["Musculação","Emagrecimento","Condicionamento físico","Treino funcional"],
    pros:[
      {name:"Rafael Gonçalves", role:"Musculação e condicionamento", loc:"Moema, São Paulo", tags:["Musculação","Condicionamento físico"], rating:4.8, reviews:93, price:"R$ 100", unit:"/aula", review:"Montou um treino que se encaixou perfeito na minha rotina corrida."},
      {name:"Larissa Nunes", role:"Emagrecimento e treino funcional", loc:"Vila Mariana, São Paulo", tags:["Emagrecimento","Treino funcional"], rating:4.9, reviews:78, price:"R$ 90", unit:"/aula", review:"Perdi 8kg em 4 meses seguindo o plano que ela montou."},
    ]
  },
  {
    id:"cuidador-idosos", icon:"🧓", name:"Cuidador(a) de idosos",
    specialties:["Período diurno","Período integral","Acompanhamento hospitalar","Cuidados noturnos"],
    pros:[
      {name:"Marlene Costa", role:"Cuidadora período integral", loc:"Santana, São Paulo", tags:["Período integral","Cuidados noturnos"], rating:4.9, reviews:62, price:"R$ 180", unit:"/diária", review:"Cuida da minha mãe com muito carinho e paciência, super confiável."},
      {name:"Osmar Vieira", role:"Acompanhamento hospitalar", loc:"Lapa, São Paulo", tags:["Acompanhamento hospitalar","Período diurno"], rating:4.7, reviews:35, price:"R$ 150", unit:"/diária", review:"Acompanhou meu pai na internação e nos deixou muito tranquilos."},
    ]
  },
  {
    id:"pet-sitter", icon:"🐕", name:"Pet sitter e dog walker",
    specialties:["Passeio diário","Hospedagem","Visitas rápidas","Adestramento básico"],
    pros:[
      {name:"Gabriela Souza", role:"Passeio e visitas rápidas", loc:"Vila Madalena, São Paulo", tags:["Passeio diário","Visitas rápidas"], rating:4.9, reviews:104, price:"R$ 40", unit:"/passeio", review:"Meu cachorro fica muito feliz quando ela chega pra passear."},
      {name:"Felipe Andrade", role:"Hospedagem para pets", loc:"Butantã, São Paulo", tags:["Hospedagem","Adestramento básico"], rating:4.8, reviews:56, price:"R$ 80", unit:"/diária", review:"Hospedou meu gato na viagem e mandava fotos todo dia."},
    ]
  },
  {
    id:"tosador-pets", icon:"✂️", name:"Tosador(a) de pets",
    specialties:["Tosa higiênica","Tosa na tesoura","Banho e tosa","Hidratação"],
    pros:[
      {name:"Cristina Barbosa", role:"Banho e tosa a domicílio", loc:"Vila Prudente, São Paulo", tags:["Banho e tosa","Tosa higiênica"], rating:4.8, reviews:89, price:"R$ 70", unit:"/atendimento", review:"Vem com todo equipamento e o cachorro nem estranha o ambiente."},
      {name:"Sandra Melo", role:"Tosa na tesoura e hidratação", loc:"Aclimação, São Paulo", tags:["Tosa na tesoura","Hidratação"], rating:4.7, reviews:41, price:"R$ 90", unit:"/atendimento", review:"Fez a tosa na tesoura com muito capricho no acabamento do pelo."},
    ]
  },
  {
    id:"professor-particular", icon:"📚", name:"Professor(a) particular",
    specialties:["Reforço escolar","Matemática","Idiomas","Preparação para provas"],
    pros:[
      {name:"Mariana Duarte", role:"Reforço escolar e matemática", loc:"Vila Mariana, São Paulo", tags:["Reforço escolar","Matemática"], rating:4.9, reviews:67, price:"R$ 80", unit:"/hora", review:"Minha filha subiu de nota em matemática depois de 2 meses de aula."},
      {name:"Henrique Lima", role:"Idiomas e preparação para provas", loc:"Perdizes, São Paulo", tags:["Idiomas","Preparação para provas"], rating:4.8, reviews:52, price:"R$ 100", unit:"/hora", review:"Me preparou pro vestibular com simulados toda semana."},
    ]
  },
  {
    id:"marido-aluguel", icon:"🧰", name:"Marido de aluguel",
    specialties:["Pequenos reparos","Montagem de móveis","Instalação de prateleiras e cortinas","Manutenção geral"],
    pros:[
      {name:"Nivaldo Cardoso", role:"Reparos e manutenção geral", loc:"Vila Mariana, São Paulo", tags:["Pequenos reparos","Manutenção geral"], rating:4.9, reviews:118, price:"R$ 80", unit:"/hora", review:"Resolveu 5 pendências da casa numa tarde só, muito prático."},
      {name:"Everton Salgado", role:"Montagem e instalação", loc:"Saúde, São Paulo", tags:["Montagem de móveis","Instalação de prateleiras e cortinas"], rating:4.7, reviews:82, price:"R$ 70", unit:"/hora", review:"Montou o home office inteiro e ainda instalou as prateleiras."},
    ]
  },
  {
    id:"borracharia", icon:"🛞", name:"Borracharia",
    specialties:["Troca de pneus","Reparo de furos","Alinhamento e balanceamento","Troca de rodas"],
    pros:[
      {name:"José Carlos Pereira", role:"Borracheiro a domicílio", loc:"Vila Prudente, São Paulo", tags:["Troca de pneus","Reparo de furos"], rating:4.8, reviews:94, price:"R$ 60", unit:"/atendimento", review:"Veio até o local em 15 minutos e resolveu o pneu furado na hora."},
      {name:"Robson Almeida", role:"Alinhamento e balanceamento", loc:"Ipiranga, São Paulo", tags:["Alinhamento e balanceamento","Troca de rodas"], rating:4.6, reviews:51, price:"R$ 90", unit:"/atendimento", review:"O carro parou de puxar pro lado depois do alinhamento."},
    ]
  },
  {
    id:"piscineiro", icon:"🏊", name:"Piscineiro",
    specialties:["Limpeza de piscina","Manutenção de equipamentos","Tratamento químico","Instalação de acessórios"],
    pros:[
      {name:"Adilson Rocha Filho", role:"Limpeza e manutenção de piscina", loc:"Morumbi, São Paulo", tags:["Limpeza de piscina","Tratamento químico"], rating:4.8, reviews:66, price:"R$ 130", unit:"/mês", review:"A piscina nunca esteve tão cristalina, vem toda semana sem falta."},
      {name:"Geraldo Nunes", role:"Manutenção de equipamentos", loc:"Granja Viana, São Paulo", tags:["Manutenção de equipamentos","Instalação de acessórios"], rating:4.6, reviews:29, price:"R$ 150", unit:"/atendimento", review:"Consertou a bomba da piscina que já tinha 2 anos parada."},
    ]
  },
  {
    id:"governanta", icon:"🏠", name:"Governanta",
    specialties:["Gestão da casa","Coordenação de funcionários","Organização geral","Casas de veraneio"],
    pros:[
      {name:"Marisa Almeida", role:"Gestão completa da casa", loc:"Jardins, São Paulo", tags:["Gestão da casa","Coordenação de funcionários"], rating:4.9, reviews:38, price:"R$ 220", unit:"/diária", review:"Organiza tudo com muita competência, a casa nunca funcionou tão bem."},
      {name:"Terezinha Campos", role:"Casas de veraneio", loc:"Alto de Pinheiros, São Paulo", tags:["Casas de veraneio","Organização geral"], rating:4.7, reviews:22, price:"R$ 200", unit:"/diária", review:"Cuida da casa de praia da família há anos, super confiável."},
    ]
  },
  {
    id:"motorista-particular", icon:"🚘", name:"Motorista particular",
    specialties:["Motorista fixo","Motorista por evento","Transporte escolar","Viagens"],
    pros:[
      {name:"Aparecido Ferreira", role:"Motorista fixo", loc:"Moema, São Paulo", tags:["Motorista fixo"], rating:4.8, reviews:71, price:"R$ 250", unit:"/diária", review:"Pontual todos os dias, muito cuidadoso dirigindo com as crianças."},
      {name:"Wanderley Souza", role:"Eventos e viagens", loc:"Brooklin, São Paulo", tags:["Motorista por evento","Viagens"], rating:4.7, reviews:44, price:"R$ 180", unit:"/diária", review:"Nos levou pra uma viagem de família, motorista muito atencioso."},
    ]
  },
  {
    id:"personal-shopper", icon:"🛍️", name:"Personal shopper",
    specialties:["Compras pessoais","Curadoria de guarda-roupa","Compras de presentes","Compras corporativas"],
    pros:[
      {name:"Vanessa Rodrigues", role:"Curadoria de guarda-roupa", loc:"Jardins, São Paulo", tags:["Curadoria de guarda-roupa","Compras pessoais"], rating:4.9, reviews:53, price:"R$ 200", unit:"/atendimento", review:"Renovou meu guarda-roupa inteiro respeitando meu orçamento."},
      {name:"Camila Duarte Ferreira", role:"Compras de presentes", loc:"Vila Olímpia, São Paulo", tags:["Compras de presentes","Compras corporativas"], rating:4.7, reviews:31, price:"R$ 150", unit:"/atendimento", review:"Escolheu os presentes de fim de ano pra toda a equipe da empresa."},
    ]
  },
  {
    id:"seguranca-particular", icon:"🛡️", name:"Segurança particular",
    specialties:["Segurança residencial","Segurança de eventos","Segurança patrimonial","Escolta"],
    pros:[
      {name:"Edilson Barros", role:"Segurança residencial", loc:"Alphaville, São Paulo", tags:["Segurança residencial"], rating:4.8, reviews:34, price:"R$ 300", unit:"/diária", review:"Muito discreto e atento, nos deixou tranquilos durante a viagem."},
      {name:"Fabiano Cruz", role:"Segurança de eventos", loc:"Itaim Bibi, São Paulo", tags:["Segurança de eventos","Segurança patrimonial"], rating:4.6, reviews:19, price:"R$ 250", unit:"/diária", review:"Cuidou da segurança da festa de 15 anos da minha filha com muito profissionalismo."},
    ]
  },
  {
    id:"esteticista", icon:"🧖", name:"Esteticista",
    specialties:["Limpeza de pele","Design de sobrancelhas","Depilação","Micropigmentação"],
    pros:[
      {name:"Priscila Nogueira", role:"Limpeza de pele e sobrancelhas", loc:"Moema, São Paulo", tags:["Limpeza de pele","Design de sobrancelhas"], rating:4.9, reviews:87, price:"R$ 90", unit:"/atendimento", review:"A pele ficou renovada, ela explica tudo que está fazendo."},
      {name:"Débora Martins", role:"Depilação e micropigmentação", loc:"Vila Mariana, São Paulo", tags:["Depilação","Micropigmentação"], rating:4.7, reviews:56, price:"R$ 120", unit:"/atendimento", review:"A micropigmentação de sobrancelha ficou super natural."},
    ]
  },
  {
    id:"maquiador", icon:"💄", name:"Maquiador(a)",
    specialties:["Maquiagem social","Maquiagem para noivas","Automaquiagem (aula)","Maquiagem artística"],
    pros:[
      {name:"Aline Barbosa", role:"Maquiagem social e festas", loc:"Pinheiros, São Paulo", tags:["Maquiagem social"], rating:4.9, reviews:64, price:"R$ 150", unit:"/atendimento", review:"Fez minha maquiagem pro casamento da minha irmã, durou a festa toda."},
      {name:"Renata Souza Lima", role:"Maquiagem para noivas", loc:"Jardins, São Paulo", tags:["Maquiagem para noivas","Automaquiagem (aula)"], rating:4.8, reviews:41, price:"R$ 400", unit:"/casamento", review:"Fez o teste de maquiagem e no dia do casamento ficou ainda melhor."},
    ]
  },
  {
    id:"costureira", icon:"🧵", name:"Costureira(o)",
    specialties:["Ajustes e consertos","Roupas sob medida","Bordado","Reforma de roupas"],
    pros:[
      {name:"Ivone Rodrigues", role:"Ajustes e consertos", loc:"Bela Vista, São Paulo", tags:["Ajustes e consertos"], rating:4.8, reviews:112, price:"R$ 40", unit:"/peça", review:"Ajustou a barra da calça na hora, muito rápida e caprichosa."},
      {name:"Neuza Aparecida Lima", role:"Roupas sob medida", loc:"Brás, São Paulo", tags:["Roupas sob medida","Reforma de roupas"], rating:4.9, reviews:58, price:"R$ 250", unit:"/peça", review:"Fez um vestido sob medida que ficou perfeito no corpo."},
    ]
  },
  {
    id:"sapateiro", icon:"👞", name:"Sapateiro",
    specialties:["Conserto de calçados","Troca de sola","Tingimento de couro","Reforma de bolsas"],
    pros:[
      {name:"Antônio Carlos Vieira", role:"Conserto de calçados", loc:"Liberdade, São Paulo", tags:["Conserto de calçados","Troca de sola"], rating:4.8, reviews:97, price:"R$ 45", unit:"/par", review:"Trocou a sola do meu sapato favorito, ficou como novo."},
      {name:"Osvaldo Pereira Reis", role:"Couro e bolsas", loc:"Santa Cecília, São Paulo", tags:["Tingimento de couro","Reforma de bolsas"], rating:4.6, reviews:33, price:"R$ 60", unit:"/peça", review:"Tingiu minha bota de couro e ficou com a cor uniforme de novo."},
    ]
  },
  {
    id:"energia-solar", icon:"☀️", name:"Instalador de energia solar",
    specialties:["Instalação de painéis","Manutenção","Limpeza de painéis","Dimensionamento de sistema"],
    pros:[
      {name:"Fábio Henrique Souza", role:"Instalação de painéis solares", loc:"Santo Amaro, São Paulo", tags:["Instalação de painéis","Dimensionamento de sistema"], rating:4.9, reviews:41, price:"R$ 3.500", unit:"/instalação", review:"Fez o projeto todo e a conta de luz caiu quase 80%."},
      {name:"Leonardo Batista", role:"Manutenção e limpeza de painéis", loc:"Interlagos, São Paulo", tags:["Manutenção","Limpeza de painéis"], rating:4.7, reviews:18, price:"R$ 250", unit:"/atendimento", review:"Fez a limpeza anual dos painéis e a geração de energia melhorou."},
    ]
  },
  {
    id:"montador-moveis", icon:"🪑", name:"Montador de móveis",
    specialties:["Guarda-roupa","Cozinha planejada","Móveis de escritório","Desmontagem"],
    pros:[
      {name:"Rogério Almeida", role:"Montagem de guarda-roupas e cozinhas", loc:"Tatuapé, São Paulo", tags:["Guarda-roupa","Cozinha planejada"], rating:4.8, reviews:92, price:"R$ 150", unit:"/serviço", review:"Montou o guarda-roupa inteiro em uma manhã, sem sobrar parafuso."},
      {name:"Diego Martins", role:"Montador e desmontador", loc:"Santana, São Paulo", tags:["Desmontagem","Móveis de escritório"], rating:4.6, reviews:37, price:"R$ 120", unit:"/serviço", review:"Desmontou tudo pra mudança e montou no apartamento novo."},
    ]
  },
  {
    id:"mudancas", icon:"🚚", name:"Mudanças e carretos",
    specialties:["Mudança residencial","Carreto","Guincho de móveis","Embalagem"],
    pros:[
      {name:"Cláudio Barbosa", role:"Carretos e pequenas mudanças", loc:"Vila Mariana, São Paulo", tags:["Carreto","Mudança residencial"], rating:4.7, reviews:118, price:"R$ 250", unit:"/frete", review:"Pontual e cuidadoso, nada chegou riscado."},
      {name:"Valdir Nascimento", role:"Mudança residencial com ajudantes", loc:"Penha, São Paulo", tags:["Mudança residencial","Embalagem"], rating:4.5, reviews:41, price:"R$ 600", unit:"/mudança", review:"Equipe rápida, terminou antes do combinado."},
    ]
  },
  {
    id:"desentupidor", icon:"🪠", name:"Desentupidor",
    specialties:["Pia e ralo","Vaso sanitário","Esgoto","Caixa de gordura"],
    pros:[
      {name:"Edson Pereira", role:"Desentupimento em geral", loc:"Mooca, São Paulo", tags:["Pia e ralo","Esgoto"], rating:4.8, reviews:76, price:"R$ 180", unit:"/atendimento", review:"Resolveu o entupimento da cozinha em meia hora."},
      {name:"Marcos Vinícius", role:"Caixa de gordura e esgoto", loc:"Ipiranga, São Paulo", tags:["Caixa de gordura","Esgoto"], rating:4.6, reviews:29, price:"R$ 220", unit:"/atendimento", review:"Explicou a causa e deu dicas pra não repetir."},
    ]
  },
  {
    id:"limpeza-pos-obra", icon:"🧽", name:"Limpeza pós-obra",
    specialties:["Apartamento","Casa","Comercial","Vidros e esquadrias"],
    pros:[
      {name:"Sandra Lopes", role:"Limpeza pós-obra residencial", loc:"Pinheiros, São Paulo", tags:["Apartamento","Vidros e esquadrias"], rating:4.9, reviews:58, price:"R$ 350", unit:"/serviço", review:"Tirou toda a poeira de obra, ficou pronto pra morar."},
      {name:"Cleide Moraes", role:"Limpeza pós-obra e comercial", loc:"Jabaquara, São Paulo", tags:["Casa","Comercial"], rating:4.6, reviews:33, price:"R$ 400", unit:"/serviço", review:"Equipe caprichosa e organizada."},
    ]
  },
  {
    id:"cozinheira", icon:"👩‍🍳", name:"Cozinheira",
    specialties:["Marmitas","Comida caseira","Cozinheira em casa","Festas pequenas"],
    pros:[
      {name:"Dona Neuza Campos", role:"Marmitas e comida caseira", loc:"Santo André, São Paulo", tags:["Marmitas","Comida caseira"], rating:4.9, reviews:134, price:"R$ 18", unit:"/marmita", review:"Tempero de casa, entrega no horário toda semana."},
      {name:"Luciana Prado", role:"Cozinheira em casa", loc:"Butantã, São Paulo", tags:["Cozinheira em casa","Festas pequenas"], rating:4.7, reviews:48, price:"R$ 170", unit:"/diária", review:"Deixou a semana inteira de refeições pronta e organizada."},
    ]
  },
  {
    id:"assistencia-celular-pc", icon:"📱", name:"Assistência de celular e computador",
    specialties:["Troca de tela","Formatação","Notebook","Redes e Wi-Fi"],
    pros:[
      {name:"Thiago Ribeiro", role:"Conserto de celulares", loc:"Centro, São Paulo", tags:["Troca de tela","Celular"], rating:4.7, reviews:201, price:"R$ 120", unit:"/serviço", review:"Trocou a tela na hora e deu garantia."},
      {name:"Renato Faria", role:"Computadores, notebooks e redes", loc:"Saúde, São Paulo", tags:["Formatação","Notebook","Redes e Wi-Fi"], rating:4.8, reviews:87, price:"R$ 100", unit:"/visita", review:"Deixou o notebook rápido de novo e arrumou o Wi-Fi."},
    ]
  },
  {
    id:"cameras-seguranca", icon:"📹", name:"Câmeras e segurança eletrônica",
    specialties:["Câmeras de vigilância","Alarme","Interfone","Portão eletrônico"],
    pros:[
      {name:"Ricardo Tavares", role:"Instalação de câmeras e alarmes", loc:"Lapa, São Paulo", tags:["Câmeras de vigilância","Alarme"], rating:4.8, reviews:64, price:"R$ 350", unit:"/instalação", review:"Instalou 4 câmeras e configurou o acesso pelo celular."},
      {name:"Anderson Cruz", role:"Interfone e portão eletrônico", loc:"Itaquera, São Paulo", tags:["Interfone","Portão eletrônico"], rating:4.5, reviews:26, price:"R$ 200", unit:"/serviço", review:"Resolveu o portão que vivia travando."},
    ]
  },
  {
    id:"fotografo", icon:"📷", name:"Fotógrafo",
    specialties:["Eventos","Retratos","Newborn","Imóveis"],
    pros:[
      {name:"Bianca Ferraz", role:"Fotografia de eventos e retratos", loc:"Vila Madalena, São Paulo", tags:["Eventos","Retratos"], rating:4.9, reviews:72, price:"R$ 500", unit:"/ensaio", review:"Fotos lindas e entregues no prazo."},
      {name:"Henrique Dias", role:"Fotografia de imóveis", loc:"Moema, São Paulo", tags:["Imóveis"], rating:4.7, reviews:39, price:"R$ 250", unit:"/imóvel", review:"Fez as fotos do meu apartamento e vendeu mais rápido."},
    ]
  },
  {
    id:"eventos-festas", icon:"🎉", name:"Eventos e festas",
    specialties:["Churrasqueiro","Garçom e copeira","Confeiteira(o)","DJ e som"],
    pros:[
      {name:"Joel Teixeira", role:"Churrasqueiro para eventos", loc:"Osasco, São Paulo", tags:["Churrasqueiro"], rating:4.8, reviews:95, price:"R$ 450", unit:"/evento", review:"Churrasco no ponto pra 40 pessoas."},
      {name:"Patrícia Andrade", role:"Bolos e doces para festas", loc:"Vila Prudente, São Paulo", tags:["Confeiteira(o)"], rating:4.9, reviews:110, price:"R$ 220", unit:"/bolo", review:"Bolo lindo e delicioso, todo mundo elogiou."},
      {name:"Fábio Lemos", role:"DJ e som para festas", loc:"Guarulhos, São Paulo", tags:["DJ e som"], rating:4.6, reviews:52, price:"R$ 700", unit:"/evento", review:"Animou a festa a noite toda."},
    ]
  },
];


let currentCategory = null;
let currentPros = []; // catálogo de exemplo + profissionais reais vindos do servidor
let activeSpecialty = "todas";

// ---------- Passo 1: categorias ----------
function normalizeSearch(str){
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

// Cartão de categoria: usa a foto img/<id>.jpg se existir; senão, a ilustração própria (art.js); senão, emoji.
function catCardHtml(c){
  const art = (window.catArt && window.catArt(c.id)) || "";
  let h = 0; for(const ch of c.id) h = (h*31 + ch.charCodeAt(0)) % 360;
  return `<div class="cat-card" data-id="${esc(c.id)}">
    <div class="cat-photo${art?" has-art":""}" data-photo="${esc(c.id)}" style="--h:${h}">${art || `<span class="cat-emoji">${c.icon}</span>`}</div>
    <div class="cat-body"><div class="cat-name">${esc(c.name)}</div>
    <div class="cat-count">${c.pros.length} profissionais</div></div>
  </div>`;
}
const photoOk = new Map(); // caminho -> true/false (evita pedir de novo o que não existe)
function tryImage(src){
  if(photoOk.has(src)) return Promise.resolve(photoOk.get(src));
  return new Promise(res=>{
    const im = new Image();
    im.onload = ()=>{ photoOk.set(src,true); res(true); };
    im.onerror = ()=>{ photoOk.set(src,false); res(false); };
    im.src = src;
  });
}
function loadCatPhotos(root){
  root.querySelectorAll(".cat-photo[data-photo]").forEach(async el=>{
    const src = "img/" + el.dataset.photo + ".jpg";
    if(await tryImage(src)){
      el.style.backgroundImage = `url("${src}")`;
      el.classList.add("has-photo");
    }
  });
}
async function loadHeroPhoto(){
  const el = document.getElementById("hero-photo");
  if(el && await tryImage("img/hero.jpg")){
    el.style.backgroundImage = 'url("img/hero.jpg")';
    el.classList.add("has-photo");
    document.getElementById("hero-header").classList.add("with-photo");
  }
}

// Áreas (grupos) de serviço: cada uma abre os serviços mais específicos.
const catGroups = [
  { id:"reformas", name:"Reformas e reparos", ids:["pedreiro","pintor","eletricista","encanador","marceneiro","gesseiro","vidraceiro","serralheiro","impermeabilizacao","chaveiro","desentupidor","marido-aluguel","montador-moveis","energia-solar","tecnico-gas","ar-condicionado"] },
  { id:"casa", name:"Casa e limpeza", ids:["domestico","passadeira","cozinheira","lavagem-estofados","limpeza-pos-obra","controle-pragas","jardineiro","piscineiro","personal-organizer","governanta","assistencia-eletrodomesticos","mudancas"] },
  { id:"autos", name:"Autos", ids:["mecanico","funilaria-pintura","auto-eletrica","estetica-automotiva","borracharia"] },
  { id:"beleza", name:"Beleza e moda", ids:["cabeleireiro","manicure","esteticista","maquiador","massoterapeuta","personal-trainer","costureira","sapateiro"] },
  { id:"familia", name:"Família e pets", ids:["babá","cuidador-idosos","pet-sitter","tosador-pets","professor-particular"] },
  { id:"eventos", name:"Eventos e fotos", ids:["eventos-festas","fotografo"] },
  { id:"tec", name:"Tecnologia e segurança", ids:["assistencia-celular-pc","cameras-seguranca","seguranca-particular"] },
  { id:"outros", name:"Outros serviços", ids:["motorista-particular","personal-shopper"] },
];
let activeGroup = "populares";
function renderGroupTabs(){
  const tabs = [{id:"populares", name:"Mais procurados"}, ...catGroups, {id:"todos", name:"Todos"}];
  const box = document.getElementById("cat-groups");
  box.innerHTML = tabs.map(t=>`<button type="button" role="tab" class="group-tab${t.id === activeGroup ? " active" : ""}" data-g="${t.id}" aria-selected="${t.id === activeGroup}">${esc(t.name)}</button>`).join("");
  box.querySelectorAll(".group-tab").forEach(b=> b.addEventListener("click", ()=>{ activeGroup = b.dataset.g; renderCategories(); }));
}
function groupList(){
  if(activeGroup === "todos") return categories;
  if(activeGroup === "populares") return categories.filter(c=>c.featured);
  const g = catGroups.find(x=>x.id === activeGroup);
  return g ? g.ids.map(id=>categories.find(c=>c.id === id)).filter(Boolean) : [];
}
function renderCategories(){
  const q = normalizeSearch(document.getElementById("topbar-search-input").value.trim());
  const grid = document.getElementById("cat-grid");
  const hint = document.getElementById("cat-hint");

  if(!q){
    // sem busca: mostra só os serviços em destaque
    hint.style.display = "none";
    document.getElementById("cat-groups").style.display = "";
    renderGroupTabs();
    const list = groupList();
    const gname = activeGroup === "populares" ? "Serviços mais procurados" : activeGroup === "todos" ? `Todos os serviços (${categories.length})` : catGroups.find(x=>x.id === activeGroup).name;
    document.getElementById("cat-title").textContent = gname;
    grid.innerHTML = list.map(catCardHtml).join("");
    loadCatPhotos(grid);
    grid.querySelectorAll(".cat-card").forEach(card=>{
      card.addEventListener("click", ()=> openCategory(card.dataset.id));
    });
    return;
  }

  hint.style.display = "none";
  document.getElementById("cat-groups").style.display = "none";
  document.getElementById("cat-title").textContent = "Resultados da busca";

  const matches = categories.filter(c=>{
    const inName = normalizeSearch(c.name).includes(q);
    const inSpecialty = c.specialties.some(s=>normalizeSearch(s).includes(q));
    return inName || inSpecialty;
  });

  if(matches.length === 0){
    grid.innerHTML = `<div class="cat-empty">Nenhum serviço encontrado com "${esc(q)}". Tente outro termo, como "pintor" ou "elétrica".</div>`;
    return;
  }

  grid.innerHTML = matches.map(catCardHtml).join("");
  loadCatPhotos(grid);
  grid.querySelectorAll(".cat-card").forEach(card=>{
    card.addEventListener("click", ()=> openCategory(card.dataset.id));
  });
}

function openCategory(id){
  currentCategory = categories.find(c=>c.id===id);
  activeSpecialty = "todas";
  document.getElementById("listing-icon").textContent = currentCategory.icon;
  document.getElementById("listing-title").textContent = currentCategory.name;
  document.getElementById("search-loc").value = "";
  document.getElementById("search-name").value = "";
  document.getElementById("min-rating").value = "0";
  document.getElementById("map-mock-wrap").style.display = "none";
  renderChips();
  currentPros = currentCategory.pros;
  applyFilters();
  showSection("step-listing");
  mergeApiPros(currentCategory);
}

// Junta o catálogo de exemplo com quem está de fato cadastrado no servidor.
async function mergeApiPros(cat){
  let list;
  try{ list = (await API.get("/professionals?category=" + encodeURIComponent(cat.name))).professionals; }
  catch(_){ return; } // servidor desligado: segue só com o catálogo de exemplo
  if(currentCategory !== cat) return;
  const byName = new Map(list.map(p => [p.name, p]));
  const merged = cat.pros.map(p => {
    const api = byName.get(p.name);
    if(api){ p.apiId = api.id; p.demo = api.demo; p.identityVerified = api.identityVerified; p.avatarId = api.avatarId; p.backgroundVerified = api.backgroundVerified; byName.delete(p.name); }
    return p;
  });
  for(const api of byName.values()){
    merged.push({
      name: api.name, role: api.specialties || api.category,
      loc: [api.neighborhood, api.city].filter(Boolean).join(", "),
      tags: api.specialties ? api.specialties.split(",").map(s=>s.trim()).filter(Boolean) : [api.category],
      rating: api.rating || 0, reviews: api.reviewCount || 0, price: "A combinar", unit: "", review: "",
      apiId: api.id, demo: false, identityVerified: api.identityVerified, backgroundVerified: api.backgroundVerified, avatarId: api.avatarId,
    });
  }
  currentPros = merged;
  applyFilters();
}

document.getElementById("btn-back").addEventListener("click", ()=> showSection("step-categories"));

// ---------- Passo 2: listagem ----------
function renderChips(){
  const row = document.getElementById("chip-row");
  const specs = ["todas", ...currentCategory.specialties];
  row.innerHTML = specs.map(s => `
    <button class="chip ${s==='todas' ? 'active' : ''}" data-spec="${s}">${s === "todas" ? "Todas especialidades" : s}</button>
  `).join("");
  row.querySelectorAll(".chip").forEach(chip=>{
    chip.addEventListener("click", ()=>{
      row.querySelectorAll(".chip").forEach(c=>c.classList.remove("active"));
      chip.classList.add("active");
      activeSpecialty = chip.dataset.spec;
      applyFilters();
    });
  });
}

// ---------- Fotos reais (enviadas ao servidor) ----------
// Reduz e reenvia a foto como JPEG antes de subir (fotos de celular passam fácil de 5 MB).
async function prepareImage(file, maxSide = 1600){
  if(!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Escolha uma imagem JPG, PNG ou WebP.");
  try{
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.85));
    if(blob) return new File([blob], "foto.jpg", { type:"image/jpeg" });
  }catch(_){ /* navegador sem suporte: envia o original */ }
  return file;
}
const photoUrl = id => "/api/photos/" + encodeURIComponent(id);
function avatarHtml(name, avatarId){
  return avatarId ? `<img src="${photoUrl(avatarId)}" alt="" loading="lazy">` : esc(initials(name));
}
function setAvatar(el, name, avatarId){
  el.innerHTML = avatarHtml(name, avatarId);
  el.classList.toggle("has-img", !!avatarId);
}

let signupPhotoFile = null;
document.getElementById("f-foto").addEventListener("change", async (e)=>{
  const f = e.target.files[0]; if(!f) return;
  try{
    signupPhotoFile = await prepareImage(f);
    document.getElementById("f-foto-preview").innerHTML = `<img src="${URL.createObjectURL(signupPhotoFile)}" alt="Foto de perfil">`;
  }catch(err){ toast(err.message, true); }
});

document.getElementById("portfolio-upload").addEventListener("change", async (e)=>{
  const f = e.target.files[0]; e.target.value = "";
  if(!f || !session || session.role !== "pro") return;
  try{
    const uploadId = await API.upload(await prepareImage(f), "portfolio");
    await API.post("/portfolio", { uploadId });
    toast("Foto adicionada ao seu portfólio.");
    renderPortfolioManage();
  }catch(err){ toast(err.message, true); }
});

async function renderPortfolioManage(){
  const wrap = document.getElementById("portfolio-manage-thumbs");
  if(!session || session.role !== "pro"){ wrap.innerHTML = ""; return; }
  let photos = [];
  try{ photos = (await API.get("/professionals/" + session.id + "/photos")).photos.filter(p => p.kind === "portfolio"); }catch(_){ /* */ }
  if(photos.length === 0){
    wrap.innerHTML = `<div class="field-hint" style="margin:0;">Nenhuma foto ainda — adicione fotos de trabalhos pra ganhar mais confiança dos clientes.</div>`;
    return;
  }
  wrap.innerHTML = photos.map(p => `<div class="portfolio-thumb has-photo"><img src="${photoUrl(p.photoId)}" alt="Trabalho anterior"><button class="thumb-remove" data-pid="${esc(String(p.portfolioId))}" aria-label="Remover foto" type="button">✕</button></div>`).join("");
  wrap.querySelectorAll(".thumb-remove").forEach(b => b.addEventListener("click", async ()=>{
    try{ await API.del("/portfolio/" + b.dataset.pid); renderPortfolioManage(); }catch(err){ toast(err.message, true); }
  }));
}

let reviewPhotoFile = null;
document.getElementById("review-photo").addEventListener("change", async (e)=>{
  const f = e.target.files[0]; if(!f) return;
  try{
    reviewPhotoFile = await prepareImage(f);
    document.getElementById("review-photo-preview").innerHTML = `<img src="${URL.createObjectURL(reviewPhotoFile)}" alt="Foto do resultado">`;
  }catch(err){ toast(err.message, true); }
});

function initials(name){
  const letters = name.match(/[A-Za-zÀ-ÿ]+/g) || [name];
  return letters.map(p=>p[0]).slice(0,2).join("").toUpperCase();
}
function stars(rating){
  const full = Math.round(rating);
  return "★".repeat(full) + "☆".repeat(5-full);
}

// ---------- Sinais de confiança derivados (protótipo: calculados, não digitados um a um) ----------
function hashStr(s){
  let h = 0;
  for(let i=0;i<s.length;i++){ h = (h*31 + s.charCodeAt(i)) | 0; }
  return Math.abs(h);
}
function proVerified(p){ return p.rating >= 4.6; }
function proMemberSince(p){
  const years = [2021, 2022, 2023, 2024];
  return years[hashStr(p.name) % years.length];
}
function proDistanceKm(p){
  return ((hashStr(p.name + "d") % 95) / 10 + 0.5).toFixed(1);
}
function parsePrice(priceStr){
  return parseInt(priceStr.replace(/\D/g,""), 10) || 0;
}

function renderCards(list){
  const grid = document.getElementById("grid");
  document.getElementById("count").textContent = list.length + (list.length===1 ? " encontrado" : " encontrados");
  if(list.length === 0){
    grid.innerHTML = `<div class="empty" style="grid-column:1/-1;">Nenhum profissional encontrado com esses filtros. Tente ampliar a busca.</div>`;
    return;
  }
  grid.innerHTML = list.map((p, idx) => `
    <div class="card">
      <div class="card-top">
        <div class="avatar${p.avatarId ? " has-img" : ""}">${avatarHtml(p.name, p.avatarId)}</div>
        <div class="who">
          <div class="name">${esc(p.name)} ${p.identityVerified ? '<span class="verified-badge" title="Documento e selfie conferidos pela equipe">✓ Identidade verificada</span>' : ''}${p.backgroundVerified ? '<span class="verified-badge" title="Certidão de antecedentes criminais conferida pela equipe">✓ Antecedentes</span>' : ''}${p.demo ? '<span class="tag-demo" title="Perfil de exemplo, não é uma pessoa real">demonstração</span>' : ''}</div>
          <div class="role">${esc(p.role)}</div>
          <div class="loc">${esc(p.loc)}${p.demo ? ` <span class="distance">· ${proDistanceKm(p)} km</span>` : ""}</div>
          ${p.demo ? `<div class="member-since">No Serviço Certo desde ${proMemberSince(p)}</div>` : ""}
        </div>
      </div>
      <div class="rating">
        ${p.reviews > 0 || p.demo
          ? `<span class="stars">${stars(p.rating)}</span><span class="num">${p.rating.toFixed(1)}</span><span class="n">(${p.reviews} avaliações)</span>`
          : `<span class="n">Novo na plataforma · ainda sem avaliações</span>`}
      </div>
      <div class="tags">${p.tags.map(t=>`<span class="tag">${esc(t)}</span>`).join("")}</div>
      ${p.review ? `<div class="review">"${esc(p.review)}"</div>` : ""}
      <div class="card-foot">
        <div class="price">${esc(p.price)}<span>${esc(p.unit)}</span></div>
        <div class="card-links">${p.apiId ? `<button class="profile-link" data-pid="${p.apiId}" type="button">Ver perfil</button>` : ""}<button class="contact-btn" data-idx="${idx}">Contatar</button></div>
      </div>
    </div>
  `).join("");
  grid.querySelectorAll(".profile-link").forEach(b=> b.addEventListener("click", ()=> openProfile(parseInt(b.dataset.pid))));
  grid.querySelectorAll(".contact-btn").forEach(btn=>{
    btn.addEventListener("click", ()=> openChat(list[parseInt(btn.dataset.idx)]));
  });
}

function applyFilters(){
  if(!currentCategory) return;
  const loc = document.getElementById("search-loc").value.trim().toLowerCase();
  const name = document.getElementById("search-name").value.trim().toLowerCase();
  const minRating = parseFloat(document.getElementById("min-rating").value);
  const sortBy = document.getElementById("sort-by").value;
  const onlyVerified = document.getElementById("only-verified").checked;

  let filtered = (currentPros.length ? currentPros : currentCategory.pros).filter(p=>{
    const matchSpec = activeSpecialty === "todas" || p.tags.includes(activeSpecialty);
    const matchLoc = !loc || p.loc.toLowerCase().includes(loc);
    const matchName = !name || p.name.toLowerCase().includes(name);
    const matchRating = p.rating >= minRating;
    return matchSpec && matchLoc && matchName && matchRating && (!onlyVerified || p.identityVerified);
  });

  if(sortBy === "rating") filtered = filtered.slice().sort((a,b)=> b.rating - a.rating);
  else if(sortBy === "price") filtered = filtered.slice().sort((a,b)=> (parsePrice(a.price) || 1e9) - (parsePrice(b.price) || 1e9));
  else if(sortBy === "distance") filtered = filtered.slice().sort((a,b)=> proDistanceKm(a) - proDistanceKm(b));

  renderCards(filtered);
  renderMapMock(filtered);
}

// ---------- Mapa ilustrativo (sem API real de geolocalização) ----------
document.getElementById("btn-toggle-map").addEventListener("click", ()=>{
  const wrap = document.getElementById("map-mock-wrap");
  const isOpen = wrap.style.display !== "none";
  wrap.style.display = isOpen ? "none" : "block";
});

function renderMapMock(list){
  const map = document.getElementById("map-mock");
  if(list.length === 0){ map.innerHTML = ""; return; }
  map.innerHTML = list.map(p => {
    const x = 8 + (hashStr(p.name + "x") % 84);
    const y = 12 + (hashStr(p.name + "y") % 76);
    return `
      <div class="map-pin" style="left:${x}%; top:${y}%;">
        <div class="pin-dot"><span>${p.tags[0] ? p.tags[0][0] : "📍"}</span></div>
        <div class="pin-label">${p.name} · ${proDistanceKm(p)} km</div>
      </div>
    `;
  }).join("");
}

["search-loc","search-name"].forEach(id=>{
  document.getElementById(id).addEventListener("input", applyFilters);
});
document.getElementById("min-rating").addEventListener("change", applyFilters);
document.getElementById("sort-by").addEventListener("change", applyFilters);
document.getElementById("only-verified").addEventListener("change", applyFilters);

renderCategories();

// ---------- Busca (única, sempre na barra fixa do topo) ----------
function runSearch(){
  showSection("step-categories");
  renderCategories();
}
document.getElementById("topbar-search-input").addEventListener("keydown", (e)=>{
  if(e.key === "Enter"){ e.preventDefault(); runSearch(); }
});
document.getElementById("topbar-search-input").addEventListener("input", ()=>{
  // Filtra ao vivo quando a pessoa já está na tela de categorias
  if(document.getElementById("step-categories").style.display !== "none"){
    renderCategories();
  }
});

// ---------- Cadastro de profissional ----------
let signupStep = 1;
const signupData = { categorias:{} }; // { catId: Set(especialidades) }

function showSection(id){
  document.getElementById("hero-header").style.display = "none";
  ["step-categories","step-listing","step-signup","step-chat","step-pro-inbox","step-messages","step-info","step-faq","step-profile","step-requests","step-favorites","step-my-services","step-legal"].forEach(s=>{
    document.getElementById(s).style.display = (s === id) ? "block" : "none";
  });
  window.scrollTo(0, 0);
  if(typeof onSectionShown === "function") onSectionShown(id);
}

function goHome(){
  document.getElementById("hero-header").style.display = "block";
  ["step-listing","step-signup","step-chat","step-pro-inbox","step-messages","step-info","step-faq","step-profile","step-requests","step-favorites","step-my-services","step-legal"].forEach(s=>{
    document.getElementById(s).style.display = "none";
  });
  document.getElementById("step-categories").style.display = "block";
  document.getElementById("topbar-search-input").value = "";
  renderCategories();
  window.scrollTo({top:0, behavior:"smooth"});
}

document.getElementById("topbar-brand").addEventListener("click", goHome);

function startProSignup(){
  signupStep = 1;
  resetSignupForm();
  renderSignupStep();
  showSection("step-signup");
}
document.querySelectorAll(".js-pro-signup").forEach(el=>{
  el.addEventListener("click", (e)=>{ e.preventDefault(); startProSignup(); });
});

document.querySelectorAll(".hp-chip[data-cat]").forEach(ch=>{
  ch.addEventListener("click", ()=>{ if(categories.some(c=>c.id===ch.dataset.cat)) openCategory(ch.dataset.cat); });
});
{
  const fs = document.getElementById("footer-support");
  if(fs) fs.addEventListener("click", (e)=>{ e.preventDefault(); document.getElementById("btn-menu").click(); });
  const fp = document.getElementById("footer-pro-area");
  if(fp) fp.addEventListener("click", (e)=>{ e.preventDefault(); openProArea(); });
}
loadHeroPhoto();
document.getElementById("hero-search").addEventListener("submit", (e)=>{
  e.preventDefault();
  const v = document.getElementById("hero-search-input").value.trim();
  const top = document.getElementById("topbar-search-input");
  top.value = v; top.dispatchEvent(new Event("input", {bubbles:true}));
  document.getElementById("step-categories").scrollIntoView({behavior:"smooth", block:"start"});
});
document.getElementById("btn-signup-back").addEventListener("click", ()=> showSection("step-categories"));
document.getElementById("btn-signup-done").addEventListener("click", ()=> showSection("step-categories"));

function resetSignupForm(){
  ["f-nome","f-cpf","f-nasc","f-email","f-tel","f-senha","f-cidade","f-bairro","f-cep"].forEach(id=>{
    document.getElementById(id).value = "";
  });
  document.getElementById("f-raio").selectedIndex = 0;
  ["nome","cpf","nasc","email","tel","senha"].forEach(k=> setError("f-"+k, "err-"+k, ""));
  signupData.categorias = {};

  document.getElementById("also-client-senha").value = "";
  setError("also-client-senha","err-also-client-senha","");
  document.getElementById("also-client-box").style.display = "block";
  document.getElementById("also-client-done").style.display = "none";
}

const stepTitles = {
  1:"Dados pessoais",
  2:"Serviços oferecidos",
  3:"Localização",
  4:"Revisão",
};

function renderSignupStep(){
  for(let i=1;i<=5;i++){
    document.getElementById("signup-step-"+i).style.display = (i===signupStep) ? "block" : "none";
  }
  document.querySelectorAll(".progress .dot").forEach(dot=>{
    dot.classList.toggle("done", parseInt(dot.dataset.step) <= signupStep);
  });

  const nav = document.getElementById("form-nav");
  const progressLabel = document.getElementById("progress-label");

  if(signupStep === 5){
    nav.style.display = "none";
    progressLabel.style.display = "none";
    // Se a pessoa já tem uma conta de cliente logada, não faz sentido oferecer de novo
    document.getElementById("also-client-box").style.display = (session && session.role === "client") ? "none" : "block";
    return;
  }
  nav.style.display = "flex";
  progressLabel.style.display = "block";
  progressLabel.textContent = `Etapa ${signupStep} de 4 · ${stepTitles[signupStep]}`;

  document.getElementById("btn-prev").style.visibility = (signupStep === 1) ? "hidden" : "visible";
  document.getElementById("btn-next").textContent = (signupStep === 4) ? "Enviar cadastro" : "Continuar";

  if(signupStep === 2) renderSignupCategories();
  if(signupStep === 4) renderReview();
}

function renderSignupCategories(){
  const grid = document.getElementById("signup-cat-grid");
  grid.innerHTML = categories.map(c => `
    <div class="check-card ${signupData.categorias[c.id] ? 'active' : ''}" data-id="${c.id}">
      <span class="cat-icon-tiny">${c.icon}</span> ${c.name}
    </div>
  `).join("");
  grid.querySelectorAll(".check-card").forEach(card=>{
    card.addEventListener("click", ()=>{
      const id = card.dataset.id;
      if(signupData.categorias[id]){
        delete signupData.categorias[id];
      } else {
        signupData.categorias[id] = new Set();
      }
      renderSignupCategories();
      renderSignupSpecialties();
    });
  });
  renderSignupSpecialties();
}

function renderSignupSpecialties(){
  const area = document.getElementById("signup-spec-area");
  const chosen = Object.keys(signupData.categorias);
  if(chosen.length === 0){ area.innerHTML = ""; return; }

  area.innerHTML = chosen.map(catId=>{
    const cat = categories.find(c=>c.id===catId);
    return `
      <div class="spec-block">
        <div class="spec-title">${cat.icon} Especialidades em ${cat.name}</div>
        <div class="check-grid" data-cat="${catId}">
          ${cat.specialties.map(s=>`
            <div class="check-card spec-chip ${signupData.categorias[catId].has(s) ? 'active' : ''}" data-cat="${catId}" data-spec="${s}">${s}</div>
          `).join("")}
        </div>
      </div>
    `;
  }).join("");

  area.querySelectorAll(".spec-chip").forEach(chip=>{
    chip.addEventListener("click", ()=>{
      const cat = chip.dataset.cat, spec = chip.dataset.spec;
      const set = signupData.categorias[cat];
      if(set.has(spec)) set.delete(spec); else set.add(spec);
      chip.classList.toggle("active");
    });
  });
}

function renderReview(){
  const nome = document.getElementById("f-nome").value || "—";
  const cpf = document.getElementById("f-cpf").value || "—";
  const nasc = document.getElementById("f-nasc").value || "—";
  const email = document.getElementById("f-email").value || "—";
  const tel = document.getElementById("f-tel").value || "—";
  const cidade = document.getElementById("f-cidade").value || "—";
  const bairro = document.getElementById("f-bairro").value || "—";
  const raio = document.getElementById("f-raio").value || "—";

  const catList = Object.entries(signupData.categorias).map(([id, specs])=>{
    const cat = categories.find(c=>c.id===id);
    const specArr = [...specs];
    return `
      <div class="review-block">
        <div class="rb-label">${cat.icon} ${cat.name}</div>
        <div class="review-tags">${specArr.length ? specArr.map(s=>`<span class="tag">${s}</span>`).join("") : '<span class="tag">Sem especialidade marcada</span>'}</div>
      </div>
    `;
  }).join("") || `<div class="review-block"><div class="rb-value" style="color:var(--ink-soft);">Nenhum serviço selecionado ainda.</div></div>`;

  document.getElementById("review-content").innerHTML = `
    <div class="review-block">
      <div class="rb-label">Nome completo</div>
      <div class="rb-value">${esc(nome)}</div>
    </div>
    <div class="field-row">
      <div class="review-block"><div class="rb-label">CPF</div><div class="rb-value">${esc(cpf)}</div></div>
      <div class="review-block"><div class="rb-label">Nascimento</div><div class="rb-value">${esc(nasc)}</div></div>
    </div>
    <div class="field-row">
      <div class="review-block"><div class="rb-label">E-mail</div><div class="rb-value">${esc(email)}</div></div>
      <div class="review-block"><div class="rb-label">WhatsApp</div><div class="rb-value">${esc(tel)}</div></div>
    </div>
    <div class="review-block">
      <div class="rb-label">Localização</div>
      <div class="rb-value">${esc(bairro)}, ${esc(cidade)} · raio: ${esc(raio)}</div>
    </div>
    <hr style="border:none;border-top:1px solid var(--line); margin:18px 0;">
    <div class="rb-label" style="margin-bottom:10px;">Serviços oferecidos</div>
    ${catList}
  `;
}

// ---------- Validações: CPF, idade mínima e duplicidade ----------

function passwordProblem(pw){
  if(pw.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
  if(!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Use letras e números na senha.";
  return "";
}

function cpfIsValid(raw){
  const cpf = raw.replace(/\D/g, "");
  if(cpf.length !== 11) return false;
  if(/^(\d)\1{10}$/.test(cpf)) return false; // 111.111.111-11 etc: inválido

  const calcDigit = (base) => {
    let sum = 0;
    let weight = base.length + 1;
    for(const d of base){ sum += parseInt(d) * weight; weight--; }
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };

  const d1 = calcDigit(cpf.slice(0,9));
  const d2 = calcDigit(cpf.slice(0,9) + d1);
  return cpf === cpf.slice(0,9) + String(d1) + String(d2);
}

function calcAge(dateStr){
  if(!dateStr) return null;
  const birth = new Date(dateStr + "T00:00:00");
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if(m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  return age;
}

function setError(fieldId, errId, message){
  const field = document.getElementById(fieldId);
  const err = document.getElementById(errId);
  if(message){
    field.classList.add("invalid");
    err.textContent = message;
    err.classList.add("show");
  } else {
    field.classList.remove("invalid");
    err.textContent = "";
    err.classList.remove("show");
  }
}

function validateStep1(){
  let ok = true;

  const nome = document.getElementById("f-nome").value.trim();
  const cpf = document.getElementById("f-cpf").value.trim();
  const nasc = document.getElementById("f-nasc").value;
  const email = document.getElementById("f-email").value.trim();
  const tel = document.getElementById("f-tel").value.trim();

  // Nome
  if(!nome){ setError("f-nome","err-nome","Informe seu nome completo."); ok = false; }
  else setError("f-nome","err-nome","");

  // CPF
  if(!cpf){ setError("f-cpf","err-cpf","Informe seu CPF."); ok = false; }
  else if(!cpfIsValid(cpf)){ setError("f-cpf","err-cpf","Esse CPF não é válido. Confira os números digitados."); ok = false; }
  else setError("f-cpf","err-cpf","");

  // Data de nascimento / idade mínima
  if(!nasc){ setError("f-nasc","err-nasc","Informe sua data de nascimento."); ok = false; }
  else {
    const age = calcAge(nasc);
    if(age === null || age < 18){ setError("f-nasc","err-nasc","É preciso ter 18 anos ou mais pra se cadastrar."); ok = false; }
    else setError("f-nasc","err-nasc","");
  }

  // E-mail
  if(!email){ setError("f-email","err-email","Informe seu e-mail."); ok = false; }
  else if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){ setError("f-email","err-email","Digite um e-mail válido."); ok = false; }
  else setError("f-email","err-email","");

  // Telefone
  if(!tel){ setError("f-tel","err-tel","Informe seu WhatsApp."); ok = false; }
  else if(tel.replace(/\D/g,"").length < 10){ setError("f-tel","err-tel","Digite um número com DDD válido."); ok = false; }
  else setError("f-tel","err-tel","");

  // Senha
  const senha = document.getElementById("f-senha").value;
  if(!senha){ setError("f-senha","err-senha","Crie uma senha pra acessar suas conversas depois."); ok = false; }
  else if(passwordProblem(senha)){ setError("f-senha","err-senha",passwordProblem(senha)); ok = false; }
  else setError("f-senha","err-senha","");

  if(!ok) return false;

  return true;
}

function validateStep(step){
  if(step === 1){
    return validateStep1();
  }
  if(step === 2){
    if(Object.keys(signupData.categorias).length === 0){
      alert("Selecione pelo menos um serviço que você oferece.");
      return false;
    }
  }
  if(step === 3){
    if(!document.getElementById("f-cidade").value.trim() || !document.getElementById("f-bairro").value.trim()){
      alert("Preencha cidade e bairro antes de continuar.");
      return false;
    }
  }
  return true;
}

document.getElementById("btn-next").addEventListener("click", async ()=>{
  if(!validateStep(signupStep)) return;
  if(signupStep === 4){
    const btn = document.getElementById("btn-next");
    btn.disabled = true; btn.textContent = "Enviando...";
    try{
      await registerPro();
      signupStep = 5;
    }catch(e){
      btn.disabled = false;
      if(e.status === 409){
        signupStep = 1;
        setError("f-email","err-email", e.message);
      } else if(e.status === 400 && /CPF|18 anos|senha|E-mail|Telefone|nome/i.test(e.message)){
        signupStep = 1;
        toast(e.message, true);
      } else {
        toast(e.message, true);
      }
    }
    btn.disabled = false;
    renderSignupStep();
    return;
  }
  signupStep++;
  renderSignupStep();
});
document.getElementById("btn-prev").addEventListener("click", ()=>{
  if(signupStep > 1){ signupStep--; renderSignupStep(); }
});

function maskCpfInput(e){
  let v = e.target.value.replace(/\D/g,"").slice(0,11);
  v = v.replace(/(\d{3})(\d)/, "$1.$2");
  v = v.replace(/(\d{3})(\d)/, "$1.$2");
  v = v.replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  e.target.value = v;
}
document.getElementById("f-cpf").addEventListener("input", maskCpfInput);
document.getElementById("c-cpf").addEventListener("input", maskCpfInput);

// ---------- Painel de suporte (fale conosco) ----------
const menuBtn = document.getElementById("btn-menu");
const drawer = document.getElementById("drawer");
const drawerOverlay = document.getElementById("drawer-overlay");

function openDrawer(){
  drawer.classList.add("open");
  drawerOverlay.classList.add("open");
}
function closeDrawer(){
  drawer.classList.remove("open");
  drawerOverlay.classList.remove("open");
}

menuBtn.addEventListener("click", openDrawer);
document.getElementById("drawer-close").addEventListener("click", closeDrawer);
drawerOverlay.addEventListener("click", closeDrawer);
document.addEventListener("keydown", (e)=>{
  if(e.key === "Escape") closeDrawer();
});

document.getElementById("btn-send-support").addEventListener("click", ()=>{
  const msg = document.getElementById("s-msg").value.trim();
  if(!msg){
    setError("s-msg","err-s-msg","Escreva sua dúvida, crítica ou sugestão antes de enviar.");
    return;
  }
  setError("s-msg","err-s-msg","");

  // Protótipo: aqui entraria o envio real pro backend/suporte
  document.getElementById("drawer-form-wrap").style.display = "none";
  document.getElementById("drawer-success").style.display = "block";

  setTimeout(()=>{
    closeDrawer();
    setTimeout(()=>{
      document.getElementById("drawer-form-wrap").style.display = "block";
      document.getElementById("drawer-success").style.display = "none";
      document.getElementById("s-nome").value = "";
      document.getElementById("s-email").value = "";
      document.getElementById("s-msg").value = "";
      document.getElementById("s-tipo").selectedIndex = 0;
    }, 400);
  }, 2200);
});

// ======================================================================
// Conversas, agendamento, pagamento retido, denúncia/bloqueio (tudo via API)
// ======================================================================

const clientCtx = { viewer:"client", boxId:"chat-box", panelId:"appt-panel", convId:null, detail:null, msgs:[] };
const proCtx    = { viewer:"pro",    boxId:"pro-thread-box", panelId:"pro-appt-panel", convId:null, detail:null, msgs:[] };
let chatPro = null;          // profissional aberto no chat do cliente
let reportTarget = null;     // { userId, name } da denúncia em andamento

function seenMap(){
  try{ return JSON.parse(localStorage.getItem("sc_seen_" + (session ? session.id : "x")) || "{}"); }catch(_){ return {}; }
}
function markSeen(convId, at){
  try{
    const m = seenMap(); m[convId] = at || Date.now();
    localStorage.setItem("sc_seen_" + session.id, JSON.stringify(m));
  }catch(_){ /* sem localStorage: segue sem o indicador */ }
}

function renderMessages(ctx){
  const box = document.getElementById(ctx.boxId);
  const stick = box.scrollTop + box.clientHeight >= box.scrollHeight - 40;
  box.innerHTML = ctx.msgs.map(m => `
    <div class="bubble ${m.mine ? "me" : "pro"}">${esc(m.body)}${m.flagged ? '<div style="font-size:11px;opacity:.75;margin-top:4px;">⚠ Combinar ou pagar por fora não tem proteção.</div>' : ""}</div>
  `).join("") || `<div class="inbox-empty">Nenhuma mensagem ainda. Diga olá!</div>`;
  if(stick) box.scrollTop = box.scrollHeight;
}

async function loadThread(ctx, silent){
  if(!ctx.convId) return;
  try{
    const [detail, msgs] = await Promise.all([
      API.get("/conversations/" + ctx.convId),
      API.get("/conversations/" + ctx.convId + "/messages"),
    ]);
    ctx.detail = detail; ctx.msgs = msgs.messages;
    renderMessages(ctx);
    renderApptPanel(ctx);
    const last = ctx.msgs[ctx.msgs.length - 1];
    if(last) markSeen(ctx.convId, last.at);
  }catch(e){
    if(!silent) toast(e.message, true);
  }
}

async function sendMessage(ctx, inputId){
  const input = document.getElementById(inputId);
  const text = input.value.trim();
  if(!text || !ctx.convId) return;
  input.value = "";
  try{
    const r = await API.post("/conversations/" + ctx.convId + "/messages", { body:text });
    if(r.warning) toast(r.warning);
  }catch(e){
    input.value = text;
    toast(e.message, true);
  }
  loadThread(ctx, true);
}

// ---------- Painel do agendamento (cliente e profissional) ----------
function renderApptPanel(ctx){
  const el = document.getElementById(ctx.panelId);
  const a = ctx.detail && ctx.detail.appointment;
  const reviewPrompt = document.getElementById("review-prompt");
  if(ctx.viewer === "client") reviewPrompt.style.display = "none";
  if(!a){ el.style.display = "none"; el.innerHTML = ""; return; }

  const when = fmtWhen(a.startsAt);
  const isClient = ctx.viewer === "client";
  const mineProposal = a.createdBy === session.id;
  const pay = a.payment;
  const past = a.startsAt <= Date.now();
  let html = "", actions = [], warn = false;

  if(a.status === "proposed"){
    if(mineProposal){
      html = `<p class="appt-line">📅 Você propôs <strong>${when}</strong> por <strong>${money(a.priceCents)}</strong>. Aguardando a outra pessoa confirmar.</p>`;
      actions = [["cancel","Cancelar proposta","btn-ghost"]];
    } else {
      html = `<p class="appt-line">📅 Proposta de serviço para <strong>${when}</strong> por <strong>${money(a.priceCents)}</strong>.</p>`;
      actions = [["confirm","Aceitar","btn-primary"], ["cancel","Recusar","btn-ghost"]];
    }
  } else if(a.status === "confirmed" && !pay){
    if(isClient){
      html = `<p class="appt-line">✅ Confirmado para <strong>${when}</strong> · ${money(a.priceCents)}.</p>
              <p class="appt-line">Pague agora pra garantir o horário. O valor fica <strong>retido pela plataforma</strong> e só é liberado ao profissional quando você confirmar que o serviço foi feito.</p>`;
      actions = [["pay","Pagar " + money(a.priceCents),"btn-primary"], ["cancel","Cancelar","btn-ghost"]];
    } else {
      html = `<p class="appt-line">✅ Confirmado para <strong>${when}</strong> · ${money(a.priceCents)}. Aguardando o cliente pagar (o valor fica retido até o fim do serviço).</p>`;
      actions = [["cancel","Cancelar","btn-ghost"]];
    }
  } else if(a.status === "confirmed" && pay && pay.status === "held"){
    html = `<p class="appt-line">🔒 Pagamento de <strong>${money(a.payment.amountCents)}</strong> retido. Serviço em <strong>${when}</strong>.</p>`;
    if(isClient){
      if(past){
        html += `<p class="appt-line">O serviço foi feito direitinho? Libere o pagamento. Se algo deu errado, abra uma disputa e o valor continua retido.</p>`;
        actions = [["complete","Serviço concluído: liberar pagamento","btn-primary"], ["dispute","Tive um problema","btn-ghost"]];
      } else {
        html += `<p class="appt-line">A liberação fica disponível a partir do horário marcado.</p>`;
        actions = [["dispute","Tive um problema","btn-ghost"], ["cancel","Cancelar (reembolso)","btn-ghost"]];
      }
    } else {
      html += `<p class="appt-line">Faça o serviço. O valor é liberado quando o cliente confirmar.</p>`;
      actions = [["cancel","Cancelar","btn-ghost"]];
    }
  } else if(a.status === "disputed"){
    warn = true;
    html = `<p class="appt-line">⚠️ Disputa aberta. Nossa equipe vai analisar e o valor de <strong>${money(a.priceCents)}</strong> continua retido até a decisão.</p>`;
  } else if(a.status === "completed"){
    html = `<p class="appt-line">🎉 Serviço de <strong>${when}</strong> concluído. Pagamento liberado ao profissional.</p>`;
    if(isClient && !a.reviewed) reviewPrompt.style.display = "flex";
    if(a.reviewed) html += `<p class="appt-line">⭐ Avaliação enviada. Obrigado!</p>`;
  }

  html += `<p class="appt-note">Ambiente de testes: o pagamento é simulado e nenhum dinheiro é movimentado.</p>`;
  el.className = "appt-panel" + (warn ? " warn" : "");
  el.innerHTML = html + (actions.length ? `<div class="appt-actions">${actions.map(([k,l,c])=>`<button class="btn ${c}" data-act="${k}" type="button">${l}</button>`).join("")}</div>` : "");
  el.style.display = "block";
  el.querySelectorAll("[data-act]").forEach(b => b.addEventListener("click", ()=> apptAction(ctx, a, b.dataset.act, b)));
}

async function apptAction(ctx, appt, act, btn){
  if(act === "pay" && !session.emailVerified){
    toast("Confirme seu e-mail antes de pagar.", true);
    openVerify();
    return;
  }
  if(act === "cancel" && appt.payment && !confirm("Cancelar este agendamento? O valor retido será devolvido ao cliente.")) return;
  if(act === "dispute" && !confirm("Abrir uma disputa? O valor continua retido até a nossa equipe decidir.")) return;
  if(act === "complete" && !confirm("Confirmar que o serviço foi concluído? O pagamento será liberado ao profissional.")) return;
  btn.disabled = true;
  try{
    await API.post("/appointments/" + appt.id + "/" + act);
    toast({ confirm:"Agendamento confirmado.", pay:"Pagamento realizado e retido com segurança.", complete:"Pagamento liberado ao profissional.", dispute:"Disputa aberta.", cancel:"Agendamento cancelado." }[act]);
  }catch(e){
    toast(e.message, true);
  }
  loadThread(ctx, true);
}

// ---------- Chat do cliente ----------
function requireClient(){
  if(!session){
    toast("Entre ou crie sua conta para falar com o profissional.");
    openAuth("login");
    return false;
  }
  if(session.role !== "client"){
    toast("Você está logado como profissional. Para contratar, entre com uma conta de cliente.", true);
    return false;
  }
  return true;
}

async function openChat(pro){
  if(!pro.apiId){
    toast("Chat, login e agendamento precisam do servidor ligado. Rode o site no seu computador (veja o README) ou, se já roda, execute \"npm run seed\".", true);
    return;
  }
  if(!requireClient()) return;
  try{
    const r = await API.post("/conversations", { proId: pro.apiId });
    clientCtx.convId = r.conversationId;
  }catch(e){ toast(e.message, true); return; }
  chatPro = pro;

  setAvatar(document.getElementById("chat-avatar"), pro.name, pro.avatarId);
  document.getElementById("chat-name").textContent = pro.name;
  document.getElementById("chat-role").textContent = pro.role || "";
  document.getElementById("chat-loc").textContent = pro.loc || "";
  document.getElementById("chat-loc").style.display = pro.loc ? "" : "none";

  const thumbsWrap = document.querySelector("#portfolio-strip .portfolio-thumbs");
  thumbsWrap.innerHTML = "";
  API.get("/professionals/" + pro.apiId + "/photos").then(r=>{
    if(chatPro !== pro) return;
    thumbsWrap.innerHTML = r.photos.length
      ? r.photos.map(p => `<div class="portfolio-thumb has-photo"><a href="${photoUrl(p.photoId)}" target="_blank" rel="noopener"><img src="${photoUrl(p.photoId)}" alt="${p.kind === "review" ? "Resultado de um serviço" : "Trabalho anterior"}" loading="lazy"></a></div>`).join("")
      : `<div class="portfolio-empty">Este profissional ainda não publicou fotos.</div>`;
  }).catch(()=>{});

  document.getElementById("schedule-card").style.display = "none";
  document.getElementById("s-data").value = "";
  document.getElementById("s-hora").selectedIndex = 0;
  document.getElementById("s-valor").value = chatPro.price && /\d/.test(chatPro.price) ? parsePrice(chatPro.price) : "";
  setError("s-data","err-schedule","");
  document.getElementById("chat-input").value = "";
  document.getElementById("review-form").style.display = "none";
  document.getElementById("review-prompt").style.display = "none";
  document.getElementById("appt-panel").style.display = "none";
  clientCtx.msgs = []; clientCtx.detail = null;
  renderMessages(clientCtx);
  showSection("step-chat");
  loadThread(clientCtx);
}

document.getElementById("btn-chat-back").addEventListener("click", ()=> showSection("step-listing"));
document.getElementById("btn-chat-send").addEventListener("click", ()=> sendMessage(clientCtx, "chat-input"));
document.getElementById("chat-input").addEventListener("keydown", (e)=>{ if(e.key === "Enter") sendMessage(clientCtx, "chat-input"); });

document.getElementById("btn-ask-quote").addEventListener("click", async ()=>{
  try{
    await API.post("/conversations/" + clientCtx.convId + "/messages", { body:"Oi! Gostaria de pedir um orçamento pra esse serviço." });
  }catch(e){ toast(e.message, true); }
  loadThread(clientCtx, true);
});

document.getElementById("btn-open-schedule").addEventListener("click", ()=>{
  document.getElementById("schedule-card").style.display = "block";
});
document.getElementById("btn-cancel-schedule").addEventListener("click", ()=>{
  document.getElementById("schedule-card").style.display = "none";
});

document.getElementById("btn-confirm-schedule").addEventListener("click", async ()=>{
  const dataVal = document.getElementById("s-data").value;
  const horaVal = document.getElementById("s-hora").value;
  const valor = parseFloat(document.getElementById("s-valor").value);
  if(!(valor >= 10)){ setError("s-data","err-schedule","Informe o valor combinado (mínimo R$ 10)."); return; }
  if(!dataVal){ setError("s-data","err-schedule","Escolha uma data pro serviço."); return; }
  if(!horaVal){ setError("s-data","err-schedule","Escolha um horário pro serviço."); return; }
  const startsAt = new Date(dataVal + "T" + horaVal + ":00");
  if(startsAt.getTime() < Date.now()){ setError("s-data","err-schedule","Escolha uma data e hora futuras."); return; }
  setError("s-data","err-schedule","");
  try{
    await API.post("/appointments", { conversationId: clientCtx.convId, startsAt: startsAt.toISOString(), priceCents: Math.round(valor * 100) });
    document.getElementById("schedule-card").style.display = "none";
    toast("Proposta enviada. O profissional precisa aceitar.");
  }catch(e){ setError("s-data","err-schedule", e.message); }
  loadThread(clientCtx, true);
});

// ---------- Avaliação pós-serviço ----------
const reviewCriteriaList = [
  { key:"pontualidade", label:"Pontualidade" },
  { key:"qualidade", label:"Qualidade do serviço" },
  { key:"custoBeneficio", label:"Custo-benefício" },
];
let reviewScores = {};

function renderReviewCriteria(){
  reviewScores = {};
  const wrap = document.getElementById("review-criteria");
  wrap.innerHTML = reviewCriteriaList.map(c => `
    <div class="review-criterion" data-key="${c.key}">
      <span class="rc-label">${c.label}</span>
      <span class="rc-stars">${[1,2,3,4,5].map(n=>`<span data-n="${n}">★</span>`).join("")}</span>
    </div>
  `).join("");
  wrap.querySelectorAll(".review-criterion").forEach(row=>{
    const key = row.dataset.key;
    row.querySelectorAll(".rc-stars span").forEach(starEl=>{
      starEl.addEventListener("click", ()=>{
        const n = parseInt(starEl.dataset.n);
        reviewScores[key] = n;
        row.querySelectorAll(".rc-stars span").forEach(s=>{
          s.classList.toggle("active", parseInt(s.dataset.n) <= n);
        });
      });
    });
  });
}

document.getElementById("btn-open-review").addEventListener("click", ()=>{
  document.getElementById("review-prompt").style.display = "none";
  document.getElementById("review-form").style.display = "block";
  document.getElementById("review-comment").value = "";
  renderReviewCriteria();
});

document.getElementById("btn-submit-review").addEventListener("click", async ()=>{
  if(Object.keys(reviewScores).length < reviewCriteriaList.length){
    toast("Dê uma nota pra todos os critérios antes de enviar.", true);
    return;
  }
  const a = clientCtx.detail && clientCtx.detail.appointment;
  if(!a) return;
  try{
    const body = { appointmentId: a.id, criteria: { ...reviewScores }, comment: document.getElementById("review-comment").value.trim() };
    if(reviewPhotoFile) body.photoUploadId = await API.upload(reviewPhotoFile, "review");
    await API.post("/reviews", body);
    reviewPhotoFile = null; document.getElementById("review-photo-preview").textContent = "📷";
    document.getElementById("review-form").style.display = "none";
    toast("Avaliação enviada. Obrigado pelo feedback!");
  }catch(e){ toast(e.message, true); }
  loadThread(clientCtx, true);
});

// ---------- Denunciar e bloquear ----------
function openReport(target){
  reportTarget = target;
  document.getElementById("report-title").textContent = "Denunciar " + target.name;
  document.getElementById("report-details").value = "";
  document.getElementById("report-reason").selectedIndex = 0;
  setErrorText("err-report", "");
  document.getElementById("report-overlay").classList.add("open");
}
function setErrorText(id, msg){
  const el = document.getElementById(id);
  el.textContent = msg; el.classList.toggle("show", !!msg);
}
document.getElementById("report-close").addEventListener("click", ()=> document.getElementById("report-overlay").classList.remove("open"));
document.getElementById("btn-report-send").addEventListener("click", async ()=>{
  try{
    await API.post("/reports", {
      userId: reportTarget.userId,
      reason: document.getElementById("report-reason").value,
      details: document.getElementById("report-details").value.trim(),
    });
    document.getElementById("report-overlay").classList.remove("open");
    toast("Denúncia enviada. Obrigado por ajudar a manter o site seguro.");
    leaveThreadAfterSafetyAction();
  }catch(e){ setErrorText("err-report", e.message); }
});
async function blockUser(target){
  if(!confirm(`Bloquear ${target.name}? Vocês não poderão mais trocar mensagens.`)) return;
  try{
    await API.post("/blocks", { userId: target.userId });
    toast(target.name + " foi bloqueado.");
    leaveThreadAfterSafetyAction();
  }catch(e){ toast(e.message, true); }
}
function leaveThreadAfterSafetyAction(){
  if(document.getElementById("step-chat").style.display === "block") showSection("step-listing");
  else if(document.getElementById("pro-thread-view").style.display === "flex") openInboxView();
}
document.getElementById("btn-chat-report").addEventListener("click", ()=>{
  if(clientCtx.detail) openReport({ userId: clientCtx.detail.other.id, name: clientCtx.detail.other.name });
});
document.getElementById("btn-chat-block").addEventListener("click", ()=>{
  if(clientCtx.detail) blockUser({ userId: clientCtx.detail.other.id, name: clientCtx.detail.other.name });
});
document.getElementById("btn-pro-report").addEventListener("click", ()=>{
  if(proCtx.detail) openReport({ userId: proCtx.detail.other.id, name: proCtx.detail.other.name });
});
document.getElementById("btn-pro-block").addEventListener("click", ()=>{
  if(proCtx.detail) blockUser({ userId: proCtx.detail.other.id, name: proCtx.detail.other.name });
});

// ======================================================================
// Área do profissional
// ======================================================================

document.getElementById("btn-pro-back").addEventListener("click", ()=> showSection("step-categories"));
document.getElementById("link-go-signup").addEventListener("click", (e)=>{
  e.preventDefault();
  signupStep = 1;
  resetSignupForm();
  renderSignupStep();
  showSection("step-signup");
});

function resetProLoginForm(){
  document.getElementById("pro-login-id").value = "";
  document.getElementById("pro-login-senha").value = "";
  setError("pro-login-id","err-pro-login-id","");
  setError("pro-login-senha","err-pro-login-senha","");
}

function openProArea(){
  showSection("step-pro-inbox");
  if(session && session.role === "pro"){ openInboxView(); return; }
  resetProLoginForm();
  document.getElementById("pro-login-view").style.display = "block";
  document.getElementById("pro-inbox-view").style.display = "none";
  document.getElementById("pro-thread-view").style.display = "none";
  if(session && session.role === "client") toast("Você está logado como cliente. Entre com sua conta de profissional.");
}

document.getElementById("btn-pro-login").addEventListener("click", async ()=>{
  const idValue = document.getElementById("pro-login-id").value.trim();
  const senha = document.getElementById("pro-login-senha").value;
  if(!idValue){ setError("pro-login-id","err-pro-login-id","Informe seu e-mail ou CPF."); return; }
  setError("pro-login-id","err-pro-login-id","");
  if(!senha){ setError("pro-login-senha","err-pro-login-senha","Informe sua senha."); return; }
  try{
    const r = await API.post("/auth/login", { identifier:idValue, password:senha, role:"pro" });
    session = r.user;
    updateAccountUI();
    openInboxView();
  }catch(e){
    setError("pro-login-senha","err-pro-login-senha", e.message);
  }
});

document.getElementById("btn-pro-switch").addEventListener("click", ()=> logout());

function openInboxView(){
  document.getElementById("pro-login-view").style.display = "none";
  document.getElementById("pro-thread-view").style.display = "none";
  document.getElementById("pro-inbox-view").style.display = "flex";
  document.getElementById("pro-inbox-avatar").textContent = initials(session.name);
  document.getElementById("pro-inbox-name").textContent = session.name;
  document.getElementById("pro-inbox-role").textContent = session.identityVerified ? "Identidade verificada ✓" : "Profissional";
  proCtx.convId = null;
  renderPortfolioManage();
  renderIdentityBox();
  loadInbox();
  loadProRequests();
  renderBackgroundBox();
  loadAvailabilityEditor();
  loadEarnings();
}

async function loadInbox(){
  const list = document.getElementById("inbox-list");
  let convs;
  try{ convs = (await API.get("/conversations")).conversations; }
  catch(e){ list.innerHTML = `<div class="inbox-empty">${esc(e.message)}</div>`; return; }
  const seen = seenMap();
  const unread = convs.filter(c => !c.lastMine && c.lastAt && c.lastAt > (seen[c.id] || 0));
  const badge = document.getElementById("inbox-unread-badge");
  if(unread.length){
    badge.textContent = unread.length + (unread.length === 1 ? " nova mensagem" : " novas mensagens");
    badge.style.display = "inline-flex";
  } else badge.style.display = "none";

  if(!convs.length){
    list.innerHTML = `<div class="inbox-empty">Nenhuma conversa recebida ainda. Quando um cliente clicar em "Contatar" no seu perfil, a conversa aparece aqui.</div>`;
    return;
  }
  list.innerHTML = convs.map(c => {
    const isUnread = unread.includes(c);
    return `
      <div class="inbox-item" data-id="${c.id}" data-name="${esc(c.otherName)}">
        <div class="avatar${c.otherAvatarId ? " has-img" : ""}">${avatarHtml(c.otherName, c.otherAvatarId)}</div>
        <div class="who">
          <div class="name">${esc(c.otherName)}${c.blocked ? " · bloqueado" : ""}</div>
          <div class="preview">${esc(c.lastMessage || "Sem mensagens ainda")}</div>
        </div>
        ${isUnread ? '<span class="unread-dot"></span>' : ""}
      </div>`;
  }).join("");
  list.querySelectorAll(".inbox-item").forEach(item=>{
    item.addEventListener("click", ()=> openProThread(parseInt(item.dataset.id), item.dataset.name));
  });
}

function openProThread(convId, name){
  proCtx.convId = convId; proCtx.detail = null; proCtx.msgs = [];
  document.getElementById("pro-thread-avatar").textContent = initials(name);
  document.getElementById("pro-thread-name").textContent = name;
  document.getElementById("pro-appt-panel").style.display = "none";
  document.getElementById("pro-inbox-view").style.display = "none";
  document.getElementById("pro-login-view").style.display = "none";
  document.getElementById("pro-thread-view").style.display = "flex";
  document.getElementById("pro-thread-input").value = "";
  renderMessages(proCtx);
  loadThread(proCtx);
}

document.getElementById("btn-pro-thread-back").addEventListener("click", ()=>{ openInboxView(); });
document.getElementById("btn-pro-thread-send").addEventListener("click", ()=> sendMessage(proCtx, "pro-thread-input"));
document.getElementById("pro-thread-input").addEventListener("keydown", (e)=>{ if(e.key === "Enter") sendMessage(proCtx, "pro-thread-input"); });

// ---------- Verificação de identidade do profissional ----------
function renderIdentityBox(){
  const box = document.getElementById("identity-box");
  const st = session.identityStatus || "none";
  const labels = { none:"Não enviada", pending:"Em análise", approved:"Identidade verificada ✓", rejected:"Não aprovada" };
  let body = "";
  if(st === "approved"){
    body = `<p style="margin:6px 0 0;">Seu perfil exibe o selo <strong>Identidade verificada</strong> pros clientes.</p>`;
  } else if(st === "pending"){
    body = `<p style="margin:6px 0 0;">Recebemos seus arquivos e nossa equipe está conferindo. Você será avisado quando terminar.</p>`;
  } else {
    body = `
      <p style="margin:6px 0 10px;">${st === "rejected" ? "Não conseguimos confirmar com os arquivos enviados. Envie de novo com fotos nítidas. " : ""}Envie seu <strong>RG ou CNH</strong> e uma <strong>selfie</strong>. Só a nossa equipe de verificação vê esses arquivos.</p>
      <div class="field"><label>Documento</label>
        <select id="id-doctype"><option value="rg">RG</option><option value="cnh">CNH</option></select></div>
      <div class="field"><label>Foto ou PDF do documento</label>
        <input type="file" id="id-doc" accept="image/jpeg,image/png,image/webp,application/pdf"></div>
      <div class="field"><label>Selfie segurando o documento</label>
        <input type="file" id="id-selfie" accept="image/jpeg,image/png,image/webp"></div>
      <div class="field-error" id="err-identity"></div>
      <button class="btn btn-primary" id="btn-identity-send" type="button">Enviar para verificação</button>`;
  }
  box.innerHTML = `<h4>Verificação de identidade <span class="identity-status ${st}">${labels[st]}</span></h4>${body}`;
  const sendBtn = document.getElementById("btn-identity-send");
  if(sendBtn) sendBtn.addEventListener("click", submitIdentity);
}

async function submitIdentity(){
  const doc = document.getElementById("id-doc").files[0];
  const selfie = document.getElementById("id-selfie").files[0];
  if(!doc || !selfie){ setErrorText("err-identity", "Escolha o documento e a selfie."); document.getElementById("err-identity").classList.add("show"); return; }
  const btn = document.getElementById("btn-identity-send");
  btn.disabled = true; btn.textContent = "Enviando...";
  try{
    const documentUploadId = await API.upload(doc);
    const selfieUploadId = await API.upload(selfie);
    await API.post("/identity", { docType: document.getElementById("id-doctype").value, documentUploadId, selfieUploadId });
    await refreshSession();
    renderIdentityBox();
    toast("Arquivos enviados. Vamos conferir e avisar você.");
  }catch(e){
    btn.disabled = false; btn.textContent = "Enviar para verificação";
    setErrorText("err-identity", e.message);
  }
}

// ======================================================================
// Meus serviços (cliente e profissional)
// ======================================================================
document.getElementById("link-my-services").addEventListener("click", ()=>{
  document.getElementById("account-menu").classList.remove("open");
  renderMyServices();
  showSection("step-my-services");
});
document.getElementById("btn-my-services-back").addEventListener("click", goHome);

const apptLabels = { proposed:"Aguardando confirmação", confirmed:"Confirmado", completed:"Concluído", cancelled:"Cancelado", disputed:"Em disputa" };

async function renderMyServices(){
  const list = document.getElementById("my-services-list");
  if(!session){
    list.innerHTML = `<div class="inbox-empty">Você ainda não está logado. Entre ou crie uma conta pra ver seus agendamentos aqui.</div>`;
    return;
  }
  list.innerHTML = `<div class="inbox-empty">Carregando...</div>`;
  let items;
  try{ items = (await API.get("/appointments")).appointments; }
  catch(e){ list.innerHTML = `<div class="inbox-empty">${esc(e.message)}</div>`; return; }
  if(!items.length){
    list.innerHTML = `<div class="inbox-empty">Nenhum serviço agendado ainda. Quando você marcar um horário, ele aparece aqui.</div>`;
    return;
  }
  list.innerHTML = items.map(a => {
    const pay = a.payment ? ` · pagamento ${({held:"retido", released:"liberado", refunded:"devolvido"})[a.payment.status]}` : "";
    return `
      <div class="my-service-card" data-conv="${a.conversationId}" data-name="${esc(a.otherName)}" data-other="${session.role === "client" ? a.proId : a.clientId}" style="cursor:pointer;">
        <div class="avatar">${esc(initials(a.otherName))}</div>
        <div class="who">
          <div class="name">${esc(a.otherName)}</div>
          <div class="meta">📅 ${fmtWhen(a.startsAt)} · ${money(a.priceCents)}${pay}</div>
        </div>
        <span class="my-service-status ${a.status === "completed" ? "avaliado" : "agendado"}">${apptLabels[a.status]}</span>
        ${session.role === "client" && a.status === "completed" ? `<button class="btn btn-ghost btn-small rehire" type="button">Contratar de novo</button>` : ""}
      </div>`;
  }).join("");
  list.querySelectorAll(".rehire").forEach(b=> b.addEventListener("click", async (e)=>{
    e.stopPropagation();
    const card = b.closest(".my-service-card");
    await openChat({ apiId: parseInt(card.dataset.other), name: card.dataset.name, role:"", loc:"", price:"" });
    document.getElementById("schedule-card").style.display = "block";
    toast("Escolha a nova data e o valor para agendar de novo.");
  }));
  list.querySelectorAll(".my-service-card").forEach(card=>{
    card.addEventListener("click", ()=>{
      const convId = parseInt(card.dataset.conv);
      if(session.role === "pro"){
        showSection("step-pro-inbox");
        openInboxView();
        openProThread(convId, card.dataset.name);
      } else {
        openChat({ apiId: parseInt(card.dataset.other), name: card.dataset.name, role:"", loc:"", price:"" });
      }
    });
  });
}

// ======================================================================
// Perfil público, favoritos e pedidos de orçamento
// ======================================================================
const fmtDay = ms => new Date(ms).toLocaleDateString("pt-BR");
function mustBeClient(msg){
  if(!session){ toast(msg); openAuth("login"); return false; }
  if(session.role !== "client"){ toast("Esta função é para contas de cliente.", true); return false; }
  return true;
}

// --- Perfil público (link compartilhável: #perfil-ID)
async function openProfile(id, fromHash){
  let pro, photos = [], reviews = [];
  try{
    pro = (await API.get("/professionals/" + id)).professional;
    photos = (await API.get("/professionals/" + id + "/photos")).photos;
    reviews = (await API.get("/professionals/" + id + "/reviews")).reviews;
  }catch(e){ toast(e.status === 404 ? "Perfil não encontrado." : e.message, true); if(fromHash) goHome(); return; }
  profileCtx = pro;
  const body = document.getElementById("profile-body");
  const place = [pro.neighborhood, pro.city].filter(Boolean).join(", ");
  body.innerHTML = `
    <div class="pf-head">
      <div class="avatar${pro.avatarId ? " has-img" : ""}">${avatarHtml(pro.name, pro.avatarId)}</div>
      <div>
        <h2>${esc(pro.name)}</h2>
        <div class="pf-meta">${esc(pro.categories.join(" · ") || pro.category)}${place ? " · " + esc(place) : ""}</div>
        <div class="pf-meta">${pro.identityVerified ? '<span class="verified-badge">✓ Identidade verificada</span> ' : ""}${pro.backgroundVerified ? '<span class="verified-badge">✓ Antecedentes verificados</span> ' : ""}${pro.demo ? '<span class="tag-demo">demonstração</span>' : ""}</div>
      </div>
      <div class="pf-actions">
        <button class="btn btn-primary" id="pf-contact" type="button">Contatar</button>
        <button class="btn btn-ghost" id="pf-fav" type="button"></button>
        <button class="btn btn-ghost" id="pf-copy" type="button">Copiar link</button>
      </div>
    </div>
    <div class="pf-stats">
      <div><b>${pro.reviewCount ? pro.rating.toFixed(1) : "—"}</b><span>${pro.reviewCount} avaliações</span></div>
      <div><b>${pro.completedServices}</b><span>serviços concluídos aqui</span></div>
      <div><b>${new Date(pro.memberSince).getFullYear()}</b><span>no Serviço Certo desde</span></div>
    </div>
    <div class="pf-sec" id="pf-avail"></div>
    ${pro.specialties ? `<div class="pf-sec"><h4>Especialidades</h4><div class="tags">${pro.specialties.split(",").map(t=>`<span class="tag">${esc(t.trim())}</span>`).join("")}</div></div>` : ""}
    ${pro.bio && pro.bio !== pro.specialties ? `<div class="pf-sec"><h4>Sobre</h4><p>${esc(pro.bio)}</p></div>` : ""}
    <div class="pf-sec"><h4>Fotos de trabalhos</h4>${photos.length ? `<div class="pf-photos">${photos.map(p=>`<a href="${photoUrl(p.photoId)}" target="_blank" rel="noopener"><img src="${photoUrl(p.photoId)}" alt="Trabalho de ${esc(pro.name)}" loading="lazy"></a>`).join("")}</div>` : '<p class="field-hint">Ainda não publicou fotos.</p>'}</div>
    <div class="pf-sec"><h4>Avaliações</h4>${reviews.length ? reviews.map(r=>`<div class="pf-review"><span class="stars">${stars(r.rating)}</span> ${esc(r.comment || "")}<div class="by">${esc(r.author)} · ${fmtDay(r.at)}</div></div>`).join("") : '<p class="field-hint">Ainda sem avaliações.</p>'}</div>`;
  const favBtn = document.getElementById("pf-fav");
  const paintFav = ()=>{ favBtn.textContent = pro.favorite ? "♥ Nos favoritos" : "♡ Favoritar"; };
  paintFav();
  favBtn.addEventListener("click", async ()=>{
    if(!mustBeClient("Entre na sua conta para salvar favoritos.")) return;
    try{
      if(pro.favorite) await API.del("/favorites/" + pro.id); else await API.post("/favorites/" + pro.id);
      pro.favorite = !pro.favorite; paintFav();
    }catch(e){ toast(e.message, true); }
  });
  document.getElementById("pf-copy").addEventListener("click", async ()=>{
    const url = location.origin + location.pathname + "#perfil-" + pro.id;
    try{ await navigator.clipboard.writeText(url); toast("Link copiado."); }catch(_){ toast(url); }
  });
  document.getElementById("pf-contact").addEventListener("click", ()=>{
    openChat({ name: pro.name, apiId: pro.id, avatarId: pro.avatarId, role: pro.specialties || pro.category, loc: place, price: "" });
  });
  API.get("/professionals/" + id + "/availability").then(r=>{
    const el = document.getElementById("pf-avail");
    if(el && r.days.length) el.innerHTML = `<h4>Atendimento</h4><p>${esc(availabilityText(r.days))}</p>`;
  }).catch(()=>{});
  showSection("step-profile");
  try{ history.replaceState(null, "", "#perfil-" + id); }catch(_){ /* */ }
}
let profileCtx = null;
document.getElementById("btn-profile-back").addEventListener("click", ()=>{
  try{ history.replaceState(null, "", location.pathname); }catch(_){ /* */ }
  if(currentCategory && document.getElementById("grid").children.length) showSection("step-listing"); else goHome();
});
function openFromHash(){
  const m = /^#perfil-(\d+)$/.exec(location.hash);
  if(m) openProfile(parseInt(m[1]), true);
  const i = /^#info-([a-z-]+)$/.exec(location.hash);
  if(i) openInfo(i[1]);
}
window.addEventListener("hashchange", openFromHash);

// --- Favoritos
async function openFavorites(){
  if(!mustBeClient("Entre para ver seus favoritos.")) return;
  showSection("step-favorites");
  const list = document.getElementById("fav-list");
  let favs;
  try{ favs = (await API.get("/favorites")).favorites; }catch(e){ list.innerHTML = `<div class="inbox-empty">${esc(e.message)}</div>`; return; }
  if(!favs.length){ list.innerHTML = `<div class="inbox-empty">Você ainda não salvou nenhum profissional. Abra um perfil e toque em "Favoritar".</div>`; return; }
  list.innerHTML = favs.map(f=>`
    <div class="inbox-item" data-id="${esc(String(f.id))}">
      <div class="avatar${f.avatarId ? " has-img" : ""}">${avatarHtml(f.name, f.avatarId)}</div>
      <div class="who"><div class="name">${esc(f.name)}</div><div class="preview">${esc(f.category)}${f.city ? " · " + esc(f.city) : ""}</div></div>
    </div>`).join("");
  list.querySelectorAll(".inbox-item").forEach(it=> it.addEventListener("click", ()=> openProfile(parseInt(it.dataset.id))));
}
document.getElementById("link-favorites").addEventListener("click", ()=>{ document.getElementById("account-menu").classList.remove("open"); openFavorites(); });
document.getElementById("btn-fav-back").addEventListener("click", ()=> showSection("step-categories"));

// --- Pedidos de orçamento (cliente)
let rqPhotoFile = null;
document.getElementById("rq-photo").addEventListener("change", async (e)=>{
  const f = e.target.files[0]; if(!f) return;
  try{
    rqPhotoFile = await prepareImage(f);
    document.getElementById("rq-photo-preview").innerHTML = `<img src="${URL.createObjectURL(rqPhotoFile)}" alt="Foto do problema">`;
  }catch(err){ toast(err.message, true); }
});
function openRequests(prefillCat){
  if(!mustBeClient("Entre ou crie sua conta para pedir orçamentos.")) return;
  const sel = document.getElementById("rq-cat");
  if(!sel.options.length) sel.innerHTML = categories.map(c=>`<option value="${esc(c.name)}">${esc(c.name)}</option>`).join("");
  if(prefillCat) sel.value = prefillCat;
  document.getElementById("rq-desc").value = "";
  setErrorText("err-rq-desc", "");
  showSection("step-requests");
  loadMyRequests();
}
async function loadMyRequests(){
  const box = document.getElementById("rq-list");
  let reqs;
  try{ reqs = (await API.get("/requests/mine")).requests; }catch(e){ box.innerHTML = `<div class="inbox-empty">${esc(e.message)}</div>`; return; }
  if(!reqs.length){ box.innerHTML = `<div class="inbox-empty">Você ainda não fez nenhum pedido.</div>`; return; }
  const label = {open:"Aberto", closed:"Encerrado", expired:"Expirado"};
  box.innerHTML = reqs.map(q=>`
    <div class="rq-item">
      <div class="rq-top"><span class="rq-cat">${esc(q.category)}</span><span>${fmtDay(q.at)} · <span class="rq-tag${q.status === "open" ? "" : " off"}">${label[q.status] || q.status}</span></span></div>
      <div class="rq-desc">${esc(q.description)}</div>
      ${q.hasPhoto ? `<a href="/api/requests/${q.id}/photo" target="_blank" rel="noopener"><img class="rq-thumb" src="/api/requests/${q.id}/photo" alt="Foto do pedido"></a>` : ""}
      <div class="rq-actions">
        <span>${q.responses} ${q.responses === 1 ? "proposta recebida" : "propostas recebidas"}</span>
        ${q.responses ? `<button class="btn btn-primary btn-small rq-see" type="button">Ver propostas no chat</button>` : ""}
        ${q.status === "open" ? `<button class="btn btn-ghost btn-small rq-close" data-id="${q.id}" type="button">Encerrar pedido</button>` : ""}
      </div>
    </div>`).join("");
  box.querySelectorAll(".rq-see").forEach(b=> b.addEventListener("click", openMessages));
  box.querySelectorAll(".rq-close").forEach(b=> b.addEventListener("click", async ()=>{
    try{ await API.post("/requests/" + b.dataset.id + "/close"); loadMyRequests(); }catch(e){ toast(e.message, true); }
  }));
}
document.getElementById("btn-rq-send").addEventListener("click", async ()=>{
  const description = document.getElementById("rq-desc").value.trim();
  if(description.length < 15){ setErrorText("err-rq-desc", "Descreva melhor o que você precisa (pelo menos 15 caracteres)."); document.getElementById("err-rq-desc").classList.add("show"); return; }
  setErrorText("err-rq-desc", "");
  try{
    const body = { category: document.getElementById("rq-cat").value, description,
      city: document.getElementById("rq-city").value.trim(), neighborhood: document.getElementById("rq-bairro").value.trim() };
    if(rqPhotoFile) body.photoUploadId = await API.upload(rqPhotoFile, "request");
    await API.post("/requests", body);
    rqPhotoFile = null; document.getElementById("rq-photo-preview").textContent = "📷";
    document.getElementById("rq-desc").value = "";
    toast("Pedido enviado. As propostas chegam nas suas conversas.");
    loadMyRequests();
  }catch(e){ toast(e.message, true); }
});
document.getElementById("link-requests").addEventListener("click", ()=>{ document.getElementById("account-menu").classList.remove("open"); openRequests(); });
document.getElementById("btn-hero-quote").addEventListener("click", ()=>{
  if(session && session.role === "pro"){ openProArea(); toast("Você está como profissional. Aqui estão os pedidos de orçamento abertos."); return; }
  openRequests();
});
document.getElementById("btn-requests-back").addEventListener("click", ()=> showSection("step-categories"));
document.getElementById("link-quote-from-listing").addEventListener("click", (e)=>{ e.preventDefault(); openRequests(currentCategory && currentCategory.name); });

// --- Pedidos de orçamento (profissional)
async function loadProRequests(){
  const box = document.getElementById("pro-requests");
  let reqs;
  try{ reqs = (await API.get("/requests/open")).requests; }catch(_){ box.innerHTML = ""; return; }
  if(!reqs.length){ box.innerHTML = `<p class="field-hint" style="margin:0;">Nenhum pedido aberto nas suas categorias agora. Quando um cliente pedir orçamento, ele aparece aqui.</p>`; return; }
  box.innerHTML = reqs.map(q=>`
    <div class="rq-item" data-id="${q.id}">
      <div class="rq-top"><span class="rq-cat">${esc(q.category)}</span><span>${esc(q.client)}${q.neighborhood || q.city ? " · " + esc([q.neighborhood, q.city].filter(Boolean).join(", ")) : ""}${q.sameCity ? ' · <span class="rq-tag">na sua cidade</span>' : ""}</span></div>
      <div class="rq-desc">${esc(q.description)}</div>
      ${q.hasPhoto ? `<a href="/api/requests/${q.id}/photo" target="_blank" rel="noopener"><img class="rq-thumb" src="/api/requests/${q.id}/photo" alt="Foto do pedido"></a>` : ""}
      ${q.answered ? '<span class="rq-tag off">Você já respondeu</span>' : `
      <div class="rq-resp"><input type="text" class="rq-msg" maxlength="500" placeholder="Sua proposta: quando pode ir, o que inclui...">
        <input type="number" class="rq-price" min="1" step="1" placeholder="R$ valor">
        <button class="btn btn-primary btn-small rq-send" type="button">Enviar</button></div>`}
    </div>`).join("");
  box.querySelectorAll(".rq-send").forEach(b=> b.addEventListener("click", async ()=>{
    const item = b.closest(".rq-item");
    const message = item.querySelector(".rq-msg").value.trim();
    const price = item.querySelector(".rq-price").value;
    if(message.length < 5){ toast("Escreva uma mensagem curta com sua proposta.", true); return; }
    try{
      await API.post("/requests/" + item.dataset.id + "/respond", { message, price: price || null });
      toast("Proposta enviada. A conversa foi aberta com o cliente.");
      loadProRequests(); loadInbox();
    }catch(e){ toast(e.message, true); }
  }));
}

// ======================================================================
// Disponibilidade, ganhos e antecedentes (profissional); FAQ; recuperar senha
// ======================================================================
const WEEKDAYS = ["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"];
function availabilityText(days){
  return days.slice().sort((a,b)=>a.weekday-b.weekday).map(d=> `${WEEKDAYS[d.weekday].slice(0,3)} ${d.from}h–${d.to}h`).join(" · ");
}
async function loadAvailabilityEditor(){
  if(!session || session.role !== "pro") return;
  let days = [];
  try{ days = (await API.get("/professionals/" + session.id + "/availability")).days; }catch(_){ /* */ }
  const by = new Map(days.map(d=>[d.weekday, d]));
  const hours = Array.from({length:25}, (_,i)=>i);
  const opt = (v, sel) => hours.map(h=>`<option value="${h}"${h === sel ? " selected" : ""}>${h}h</option>`).join("");
  document.getElementById("avail-editor").innerHTML = [1,2,3,4,5,6,0].map(w=>{
    const d = by.get(w);
    return `<div class="avail-row" data-w="${w}"><label><input type="checkbox" class="av-on"${d ? " checked" : ""}> ${WEEKDAYS[w]}</label>
      <select class="av-from">${opt(0, d ? d.from : 8)}</select> até <select class="av-to">${opt(0, d ? d.to : 18)}</select></div>`;
  }).join("");
}
document.getElementById("btn-avail-save").addEventListener("click", async ()=>{
  const days = [...document.querySelectorAll("#avail-editor .avail-row")].filter(r=>r.querySelector(".av-on").checked)
    .map(r=>({ weekday: parseInt(r.dataset.w), from: parseInt(r.querySelector(".av-from").value), to: parseInt(r.querySelector(".av-to").value) }));
  try{
    const res = await fetch("/api/me/availability", { method:"PUT", headers:{ "content-type":"application/json" }, credentials:"same-origin", body: JSON.stringify({ days }) });
    const data = await res.json().catch(()=>({}));
    if(!res.ok) throw new Error(data.error || "Não foi possível salvar.");
    toast("Disponibilidade salva.");
  }catch(e){ toast(e.message, true); }
});

async function loadEarnings(){
  const box = document.getElementById("earn-box");
  let e;
  try{ e = await API.get("/me/earnings"); }catch(_){ box.innerHTML = ""; return; }
  const st = {released:"liberado", held:"retido", refunded:"devolvido"};
  box.innerHTML = `
    <div class="pf-stats" style="margin-top:0;">
      <div><b>${money(e.releasedCents)}</b><span>já liberado pra você</span></div>
      <div><b>${money(e.heldCents)}</b><span>retido até o cliente confirmar</span></div>
      <div><b>${e.completedCount}</b><span>serviços concluídos</span></div>
    </div>
    <p class="field-hint" style="margin:0 0 8px;">Os valores já descontam a comissão de 10% (${money(e.feeCents)} no total até agora).</p>
    ${e.items.length ? e.items.map(i=>`<div class="pf-review">${money(i.netCents)} · ${esc(i.client)} · <span class="rq-tag${i.status === "released" ? "" : " off"}">${st[i.status] || i.status}</span> <span class="by" style="display:inline;">${fmtDay(i.at)}</span></div>`).join("") : '<p class="field-hint">Nenhum pagamento ainda.</p>'}`;
}

function renderBackgroundBox(){
  const box = document.getElementById("background-box");
  if(!box || !session) return;
  const st = session.backgroundStatus || "none";
  const labels = { none:"Não enviada", pending:"Em análise", approved:"Verificados ✓", rejected:"Não aprovada" };
  let body;
  if(st === "approved") body = `<p style="margin:6px 0 0;">Seu perfil exibe o selo <strong>Antecedentes verificados</strong>.</p>`;
  else if(st === "pending") body = `<p style="margin:6px 0 0;">Recebemos sua certidão. Nossa equipe está conferindo.</p>`;
  else body = `
    <p style="margin:6px 0 10px;">${st === "rejected" ? "Não conseguimos confirmar a certidão enviada. Envie uma nova. " : ""}Envie sua <strong>certidão de antecedentes criminais</strong> (emitida pela Polícia Federal ou pelo tribunal do seu estado, em PDF ou foto). Só a nossa equipe vê o arquivo. Clientes que escolhem profissionais com o selo confiam mais.</p>
    <div class="field"><label>Certidão (PDF ou foto)</label><input type="file" id="bg-doc" accept="image/jpeg,image/png,image/webp,application/pdf"></div>
    <div class="field-error" id="err-bg"></div>
    <button class="btn btn-primary" id="btn-bg-send" type="button">Enviar para verificação</button>`;
  box.innerHTML = `<h4>Antecedentes criminais <span class="identity-status ${st}">${labels[st]}</span></h4>${body}`;
  const btn = document.getElementById("btn-bg-send");
  if(btn) btn.addEventListener("click", async ()=>{
    const f = document.getElementById("bg-doc").files[0];
    if(!f){ setErrorText("err-bg", "Escolha o arquivo da certidão."); document.getElementById("err-bg").classList.add("show"); return; }
    btn.disabled = true; btn.textContent = "Enviando...";
    try{
      const documentUploadId = await API.upload(f);
      await API.post("/background", { documentUploadId });
      await refreshSession(); renderBackgroundBox();
      toast("Certidão enviada. Vamos conferir e avisar você.");
    }catch(e){ btn.disabled = false; btn.textContent = "Enviar para verificação"; setErrorText("err-bg", e.message); document.getElementById("err-bg").classList.add("show"); }
  });
}

// --- FAQ
const faqItems = [
  ["Pedir orçamento ou conversar com um profissional custa algo?", "Não. Pedir orçamento, conversar e receber propostas é grátis para o cliente e para o profissional. A plataforma cobra uma comissão de 10% do valor, descontada do pagamento do serviço, só quando o serviço é concluído."],
  ["Como funciona o pagamento?", "O cliente paga pela plataforma e o valor fica retido. Só é liberado ao profissional quando o cliente confirma que o serviço foi feito. Se algo der errado, o cliente abre uma disputa e a nossa equipe analisa antes de liberar ou devolver. Neste ambiente de testes o pagamento é simulado."],
  ["O que significa o selo \"Identidade verificada\"?", "O profissional enviou documento (RG ou CNH) e uma selfie, e a nossa equipe conferiu. O selo \"Antecedentes verificados\" significa que ele também enviou a certidão de antecedentes criminais, que foi conferida."],
  ["Posso combinar e pagar fora da plataforma?", "Não recomendamos. Pagamentos por fora não têm retenção nem disputa, então você perde a proteção. O site avisa quando alguém tenta passar telefone ou combinar pagamento por fora."],
  ["Como cancelo um serviço?", "Pelo chat, no painel do agendamento. Se o pagamento já estava retido e o serviço é cancelado antes de acontecer, o valor é devolvido ao cliente."],
  ["O serviço não saiu como combinado. O que faço?", "Abra uma disputa no agendamento. O pagamento continua retido até a nossa equipe decidir."],
  ["Como me torno profissional?", "Clique em \"Quero anunciar meus serviços\", preencha o cadastro e confirme seu e-mail. Depois, envie documento e selfie para ganhar o selo de identidade, adicione fotos de trabalhos e informe seus dias e horários."],
  ["Meus dados estão seguros?", "O CPF é guardado criptografado, as fotos enviadas perdem dados de localização, e documentos de identidade só são vistos pela equipe de verificação. Você pode excluir sua conta quando quiser, no menu da sua conta."],
  ["Esqueci minha senha.", "Na tela de login, toque em \"Esqueci minha senha\". Enviamos um código por e-mail para você criar uma nova senha."],
  ["Denunciar ou bloquear alguém", "No chat há os botões \"Denunciar\" e \"Bloquear\". Contas com várias denúncias graves são suspensas até a análise."],
];
document.getElementById("faq-list").innerHTML = faqItems.map(([q,a])=>`<details class="faq-item"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("");
function openFaq(){ showSection("step-faq"); }
document.getElementById("footer-faq").addEventListener("click", (e)=>{ e.preventDefault(); openFaq(); });
document.getElementById("btn-faq-back").addEventListener("click", ()=> showSection("step-categories"));

// --- Recuperar senha
function showResetPane(){
  authOverlay.classList.add("open");
  document.querySelector(".auth-tabs").style.display = "none";
  document.getElementById("auth-login-pane").style.display = "none";
  document.getElementById("auth-signup-pane").style.display = "none";
  document.getElementById("auth-reset-pane").style.display = "block";
  document.getElementById("reset-step-1").style.display = "block";
  document.getElementById("reset-step-2").style.display = "none";
  document.getElementById("auth-title").textContent = "Recuperar senha";
  document.getElementById("auth-sub").textContent = "Informe o e-mail da conta e criamos uma nova senha.";
}
function leaveResetPane(){
  document.querySelector(".auth-tabs").style.display = "";
  document.getElementById("auth-reset-pane").style.display = "none";
  setAuthTab("login");
}
document.getElementById("link-forgot").addEventListener("click", (e)=>{ e.preventDefault(); showResetPane(); });
document.getElementById("link-forgot-pro").addEventListener("click", (e)=>{ e.preventDefault(); showResetPane(); });
document.getElementById("link-back-login").addEventListener("click", (e)=>{ e.preventDefault(); leaveResetPane(); });
document.getElementById("btn-reset-send").addEventListener("click", async ()=>{
  const email = document.getElementById("r-email").value.trim();
  if(!email){ toast("Informe o e-mail da conta.", true); return; }
  try{
    const r = await API.post("/auth/forgot", { email });
    document.getElementById("reset-step-1").style.display = "none";
    document.getElementById("reset-step-2").style.display = "block";
    if(r.devCode) toast("Modo de teste: seu código é " + r.devCode);
  }catch(e){ toast(e.message, true); }
});
document.getElementById("btn-reset-confirm").addEventListener("click", async ()=>{
  try{
    await API.post("/auth/reset", { email: document.getElementById("r-email").value.trim(), code: document.getElementById("r-code").value.trim(), newPassword: document.getElementById("r-senha").value });
    toast("Senha alterada. Entre com a nova senha.");
    document.getElementById("r-code").value = ""; document.getElementById("r-senha").value = "";
    leaveResetPane();
  }catch(e){ setErrorText("err-reset", e.message); document.getElementById("err-reset").classList.add("show"); }
});

// ======================================================================
// Páginas informativas (Como funciona, Segurança, Para profissionais, Sobre)
// ======================================================================
const infoPages = {
  "como-funciona": { title:"Como funciona", html:`
    <p class="info-lead">Do primeiro contato à avaliação, tudo acontece em um só lugar, com pagamento protegido.</p>
    <div class="info-grid">
      <div class="info-col"><h3>Para quem precisa de um serviço</h3>
        <ol class="info-steps">
          <li><b>Escolha o serviço.</b> Busque pelo nome ou navegue pelas áreas: reformas, casa e limpeza, autos, beleza e outras.</li>
          <li><b>Compare os profissionais.</b> Veja avaliações, fotos de trabalhos, dias de atendimento e os selos de identidade e antecedentes.</li>
          <li><b>Peça orçamento ou converse.</b> Descreva o que precisa (pode anexar foto) e receba propostas, ou chame direto um profissional pelo chat.</li>
          <li><b>Agende e pague pela plataforma.</b> O valor fica retido e só é liberado quando você confirmar que o serviço foi feito.</li>
          <li><b>Avalie.</b> Sua nota ajuda os próximos clientes. Se algo deu errado, abra uma disputa antes de liberar o pagamento.</li>
        </ol></div>
      <div class="info-col"><h3>Para profissionais</h3>
        <ol class="info-steps">
          <li><b>Cadastre-se.</b> É preciso ter 18 anos ou mais, CPF e confirmar o e-mail.</li>
          <li><b>Seja verificado.</b> Envie documento e selfie (e, se quiser, a certidão de antecedentes) para ganhar os selos de confiança.</li>
          <li><b>Monte seu perfil.</b> Foto, especialidades, fotos de trabalhos e dias e horários de atendimento. Você ganha um link próprio para divulgar.</li>
          <li><b>Receba pedidos e converse.</b> Responda pedidos de orçamento da sua área e combine detalhes pelo chat.</li>
          <li><b>Receba pelo trabalho feito.</b> Quando o cliente confirma, o valor é liberado, já descontada a comissão de 10%.</li>
        </ol></div>
    </div>
    <p class="info-note">Neste ambiente de testes o pagamento é simulado e nenhum dinheiro é movimentado.</p>` },
  "seguranca": { title:"Segurança", html:`
    <p class="info-lead">Entrar na casa de alguém ou contratar um desconhecido exige confiança. Por isso criamos regras claras para os dois lados.</p>
    <div class="info-cards">
      <div class="info-card"><h3>Identidade verificada</h3><p>O profissional envia documento (RG ou CNH) e uma selfie. Uma pessoa da nossa equipe confere antes de liberar o selo.</p></div>
      <div class="info-card"><h3>Antecedentes criminais</h3><p>O profissional pode anexar a certidão de antecedentes. Quando a equipe confere, o perfil ganha o selo "Antecedentes verificados".</p></div>
      <div class="info-card"><h3>Pagamento retido</h3><p>O dinheiro fica guardado até o serviço terminar. O profissional só recebe depois que o cliente confirma.</p></div>
      <div class="info-card"><h3>Disputas</h3><p>Se o serviço não saiu como combinado, o cliente abre uma disputa. O pagamento continua retido até a nossa equipe decidir entre liberar ou devolver.</p></div>
      <div class="info-card"><h3>Denúncia e bloqueio</h3><p>Qualquer pessoa pode denunciar ou bloquear outra. Contas com várias denúncias graves são suspensas até a análise.</p></div>
      <div class="info-card"><h3>Seus dados protegidos</h3><p>O CPF é guardado criptografado, as fotos enviadas perdem os dados de localização, e documentos de identidade só são vistos pela equipe de verificação. Você pode excluir sua conta quando quiser.</p></div>
    </div>
    <h3 class="info-h3">Dicas para se proteger</h3>
    <ul class="info-list">
      <li>Combine e pague sempre pela plataforma. Pagamentos por fora não têm retenção nem disputa.</li>
      <li>Confira os selos e as avaliações antes de contratar.</li>
      <li>Nunca compartilhe senhas nem códigos recebidos por e-mail. A equipe do Serviço Certo nunca pede isso.</li>
      <li>Desconfiou de algo? Use "Denunciar" no chat.</li>
    </ul>` },
  "profissionais": { title:"Anuncie seus serviços", html:`
    <p class="info-lead">Receba pedidos de clientes da sua região sem pagar para aparecer e sem pagar para conversar.</p>
    <div class="info-cards">
      <div class="info-card"><h3>Só paga quando ganha</h3><p>Cadastro, perfil, conversas e propostas são grátis. A comissão é de 10% e só incide sobre serviços concluídos e pagos pela plataforma.</p></div>
      <div class="info-card"><h3>Pedidos de orçamento</h3><p>Clientes descrevem o que precisam. Você vê os pedidos da sua categoria, com prioridade para a sua cidade, e responde com sua proposta.</p></div>
      <div class="info-card"><h3>Perfil com link próprio</h3><p>Divulgue seu perfil no WhatsApp e no Instagram, com fotos de trabalhos, avaliações e seus dias de atendimento.</p></div>
      <div class="info-card"><h3>Selos de confiança</h3><p>Identidade e antecedentes verificados aumentam a confiança do cliente e ajudam você a fechar mais serviços.</p></div>
    </div>
    <h3 class="info-h3">Exemplo de como o pagamento funciona</h3>
    <p>Serviço combinado por <b>R$ 200,00</b>. O cliente paga pela plataforma e o valor fica retido. Quando ele confirma o serviço, você recebe <b>R$ 180,00</b> e a plataforma fica com R$ 20,00 (10%). Você acompanha tudo no painel de ganhos.</p>
    <h3 class="info-h3">O que você precisa</h3>
    <ul class="info-list"><li>Ter 18 anos ou mais e CPF válido.</li><li>Confirmar seu e-mail.</li><li>Enviar documento e selfie para a verificação de identidade.</li></ul>
    <div class="info-cta"><button class="btn btn-primary js-pro-signup" type="button">Cadastrar como profissional</button> <button class="btn btn-ghost" id="info-pro-area" type="button">Já tenho cadastro</button></div>` },
  "sobre": { title:"Sobre o Serviço Certo", html:`
    <p class="info-lead">Conectamos clientes a profissionais autônomos de confiança.</p>
    <p>Muita gente que presta serviços de qualidade vive de indicação, e quem precisa de um pedreiro, uma diarista ou um eletricista nem sempre sabe em quem confiar. O Serviço Certo junta os dois lados com verificação de identidade, avaliações de clientes reais e pagamento protegido.</p>
    <p>Nosso modelo é simples: o profissional não paga para aparecer nem para conversar. A plataforma só recebe uma comissão quando o serviço é concluído.</p>
    <p class="info-note">O site está em fase de testes. Perfis marcados como "demonstração" são exemplos, e os pagamentos são simulados. Sugestões e dúvidas são bem-vindas pelo "Falar com o suporte".</p>` },
};
function openInfo(key){
  const pg = infoPages[key]; if(!pg) return;
  document.getElementById("info-body").innerHTML = `<h2>${pg.title}</h2>${pg.html}`;
  showSection("step-info");
  try{ history.replaceState(null, "", "#info-" + key); }catch(_){ /* */ }
  const pa = document.getElementById("info-pro-area");
  if(pa) pa.addEventListener("click", openProArea);
  document.querySelectorAll("#info-body .js-pro-signup").forEach(el=> el.addEventListener("click", (e)=>{ e.preventDefault(); startProSignup(); }));
}
document.querySelectorAll("[data-info]").forEach(el=> el.addEventListener("click", (e)=>{ e.preventDefault(); openInfo(el.dataset.info); }));
document.getElementById("link-how").addEventListener("click", (e)=>{ e.preventDefault(); openInfo("como-funciona"); });
document.getElementById("footer-quote").addEventListener("click", (e)=>{ e.preventDefault(); openRequests(); });
document.getElementById("btn-info-back").addEventListener("click", ()=>{ try{ history.replaceState(null, "", location.pathname); }catch(_){ /* */ } goHome(); });

// ---------- Ícone de conversas + notificação de mensagens novas ----------
function setChatBadge(n){
  const b = document.getElementById("chat-badge");
  b.textContent = n > 9 ? "9+" : String(n);
  b.style.display = n > 0 ? "" : "none";
  document.getElementById("btn-chat").setAttribute("aria-label", n > 0 ? `Minhas conversas (${n} com mensagem nova)` : "Minhas conversas");
}
async function fetchConvs(){
  try{ return (await API.get("/conversations")).conversations; }catch(_){ return null; }
}
function unreadOf(convs){
  const seen = seenMap();
  return convs.filter(c => !c.lastMine && c.lastAt && c.lastAt > (seen[c.id] || 0));
}
async function pollUnread(){
  if(!session) return;
  const convs = await fetchConvs();
  if(convs) setChatBadge(unreadOf(convs).length);
}
async function openMessages(){
  if(!session) return;
  if(session.role === "pro"){ openProArea(); return; }
  showSection("step-messages");
  await renderMessagesList();
}
async function renderMessagesList(){
  const list = document.getElementById("msg-list");
  const convs = await fetchConvs();
  if(!convs){ list.innerHTML = `<div class="inbox-empty">Não consegui carregar suas conversas.</div>`; return; }
  const unread = unreadOf(convs);
  setChatBadge(unread.length);
  if(!convs.length){ list.innerHTML = `<div class="inbox-empty">Você ainda não conversou com nenhum profissional. Escolha um serviço e clique em "Contatar".</div>`; return; }
  list.innerHTML = convs.map(c => `
    <div class="inbox-item" data-other="${esc(String(c.otherId))}" data-name="${esc(c.otherName)}" data-av="${esc(String(c.otherAvatarId ?? ""))}">
      <div class="avatar${c.otherAvatarId ? " has-img" : ""}">${avatarHtml(c.otherName, c.otherAvatarId)}</div>
      <div class="who"><div class="name">${esc(c.otherName)}${c.blocked ? " · bloqueado" : ""}</div>
      <div class="preview">${esc(c.lastMessage || "Sem mensagens ainda")}</div></div>
      ${unread.includes(c) ? '<span class="unread-dot"></span>' : ""}
    </div>`).join("");
  list.querySelectorAll(".inbox-item").forEach(it => it.addEventListener("click", ()=>{
    openChat({ name: it.dataset.name, apiId: parseInt(it.dataset.other), avatarId: it.dataset.av ? parseInt(it.dataset.av) : null, role:"", loc:"", price:"" });
  }));
}
document.getElementById("btn-chat").addEventListener("click", openMessages);
document.getElementById("btn-messages-back").addEventListener("click", ()=> showSection("step-categories"));

// ---------- Atualização automática (sem WebSocket: consulta a cada 4 s só o que está na tela) ----------
function onSectionShown(){ /* o temporizador abaixo olha o que está visível */ }
setInterval(()=>{
  if(document.hidden || !session) return;
  if(document.getElementById("step-chat").style.display === "block") loadThread(clientCtx, true);
  else if(document.getElementById("pro-thread-view").style.display === "flex") loadThread(proCtx, true);
  else if(document.getElementById("pro-inbox-view").style.display === "flex" && document.getElementById("step-pro-inbox").style.display === "block") loadInbox();
  else if(document.getElementById("step-messages").style.display === "block") openMessagesRefresh();
  pollUnread();
}, 4000);
async function openMessagesRefresh(){ if(session && session.role === "client") await renderMessagesList(); }


// ---------- Termos de uso e Política de Privacidade ----------
const legalDocs = {
  terms: `
    <div class="legal-disclaimer">Texto modelo de protótipo, escrito só pra ilustrar como a tela funcionaria — não é um documento jurídico válido nem foi revisado por um advogado.</div>
    <h4>1. Sobre a plataforma</h4>
    <p>O Serviço Certo é um espaço que conecta pessoas que precisam de um serviço a profissionais autônomos cadastrados. A plataforma não é empregadora dos profissionais nem parte do contrato de prestação de serviço firmado entre cliente e profissional.</p>
    <h4>2. Cadastro</h4>
    <p>Para usar o site como cliente ou profissional, é necessário ter 18 anos ou mais e fornecer dados verdadeiros no cadastro, incluindo CPF, nome completo e informações de contato.</p>
    <h4>3. Responsabilidades</h4>
    <p>O profissional é responsável pela qualidade, prazo e execução do serviço contratado. O cliente é responsável por fornecer informações corretas sobre o serviço desejado e efetuar o pagamento combinado pela plataforma, que retém o valor até a confirmação de que o serviço foi realizado.</p>
    <h4>4. Cancelamentos</h4>
    <p>Agendamentos podem ser cancelados por qualquer uma das partes com aviso prévio, preferencialmente pelo chat da plataforma.</p>
    <h4>5. Alterações</h4>
    <p>Estes termos podem ser atualizados a qualquer momento. Mudanças relevantes serão comunicadas na plataforma.</p>
  `,
  privacy: `
    <div class="legal-disclaimer">Texto modelo de protótipo, escrito só pra ilustrar como a tela funcionaria — não é um documento jurídico válido nem foi revisado por um advogado.</div>
    <h4>1. Dados que coletamos</h4>
    <p>Coletamos nome completo, CPF, data de nascimento, e-mail, telefone e localização (bairro/cidade) no momento do cadastro, além das mensagens trocadas no chat entre clientes e profissionais.</p>
    <h4>2. Por que coletamos CPF</h4>
    <p>O CPF é usado para confirmar a identidade da pessoa cadastrada e evitar contas duplicadas ou fraudulentas na plataforma.</p>
    <h4>3. Como usamos seus dados</h4>
    <p>Os dados são usados para conectar clientes e profissionais, viabilizar o agendamento de serviços e permitir contato entre as partes. Não vendemos dados pessoais a terceiros.</p>
    <h4>4. Seus direitos (LGPD)</h4>
    <p>Você pode solicitar a qualquer momento a confirmação, correção ou exclusão dos seus dados pessoais, conforme previsto na Lei Geral de Proteção de Dados (Lei nº 13.709/2018).</p>
    <h4>5. Contato</h4>
    <p>Dúvidas sobre privacidade podem ser enviadas pelo menu de suporte (ícone ⋯ no topo da página).</p>
  `,
};

function renderLegal(doc){
  document.getElementById("legal-content").innerHTML = legalDocs[doc];
  document.querySelectorAll(".legal-tab").forEach(tab=>{
    tab.classList.toggle("active", tab.dataset.doc === doc);
  });
}
document.querySelectorAll(".legal-tab").forEach(tab=>{
  tab.addEventListener("click", ()=> renderLegal(tab.dataset.doc));
});
function openLegal(doc){
  renderLegal(doc);
  showSection("step-legal");
}
document.getElementById("footer-terms").addEventListener("click", (e)=>{ e.preventDefault(); openLegal("terms"); });
document.getElementById("footer-privacy").addEventListener("click", (e)=>{ e.preventDefault(); openLegal("privacy"); });
document.getElementById("btn-legal-back").addEventListener("click", goHome);

// ======================================================================
// Conta: entrar, criar conta, sair, verificar e-mail, excluir conta
// ======================================================================
const accountBtn = document.getElementById("btn-account");
const authOverlay = document.getElementById("auth-overlay");

async function refreshSession(){
  try{ session = (await API.get("/session")).user; }
  catch(_){ session = null; }
  updateAccountUI();
}

function updateAccountUI(){
  const label = document.getElementById("account-btn-label");
  label.textContent = session ? "Olá, " + session.name.split(" ")[0] : "Entrar / Criar conta";
  document.getElementById("link-pro-inbox").style.display = (session && session.role === "pro") ? "block" : "none";
  document.getElementById("btn-chat").style.display = session ? "" : "none";
  document.getElementById("link-requests").style.display = (session && session.role === "client") ? "block" : "none";
  document.getElementById("link-favorites").style.display = (session && session.role === "client") ? "block" : "none";
  if(session) pollUnread(); else setChatBadge(0);
  const banner = document.getElementById("verify-banner");
  if(session && !session.emailVerified){
    document.getElementById("verify-banner-text").textContent = session.role === "pro"
      ? "Confirme seu e-mail para aparecer na busca dos clientes."
      : "Confirme seu e-mail para poder pagar e agendar com segurança.";
    banner.style.display = "flex";
  } else {
    banner.style.display = "none";
  }
}

function setAuthTab(tab){
  const login = tab === "login";
  document.getElementById("tab-login").classList.toggle("active", login);
  document.getElementById("tab-signup").classList.toggle("active", !login);
  document.getElementById("auth-login-pane").style.display = login ? "block" : "none";
  document.getElementById("auth-signup-pane").style.display = login ? "none" : "block";
  document.getElementById("auth-title").textContent = login ? "Entrar na sua conta" : "Criar sua conta";
  document.getElementById("auth-sub").textContent = login
    ? "Entre pra contratar profissionais e acompanhar seus agendamentos."
    : "Cadastre-se pra contratar profissionais com segurança. É preciso ter 18 anos ou mais.";
}
function resetAuthForm(){
  ["l-id","l-senha","c-nome","c-cpf","c-nasc","c-email","c-tel","c-senha"].forEach(id=>{ document.getElementById(id).value = ""; });
  ["l-id","l-senha","c-nome","c-cpf","c-nasc","c-email","c-tel","c-senha"].forEach(k=> setError(k, "err-" + k, ""));
  document.getElementById("auth-form-wrap").style.display = "block";
  document.getElementById("auth-success").style.display = "none";
}
function openAuth(tab){
  resetAuthForm();
  setAuthTab(tab || "login");
  authOverlay.classList.add("open");
}
function closeAuth(){ authOverlay.classList.remove("open"); }

accountBtn.addEventListener("click", (e)=>{
  e.stopPropagation();
  if(session){ document.getElementById("account-menu").classList.toggle("open"); return; }
  openAuth("login");
});
document.addEventListener("click", ()=> document.getElementById("account-menu").classList.remove("open"));
document.getElementById("auth-close").addEventListener("click", closeAuth);
authOverlay.addEventListener("click", (e)=>{ if(e.target === authOverlay) closeAuth(); });
document.getElementById("tab-login").addEventListener("click", ()=> setAuthTab("login"));
document.getElementById("tab-signup").addEventListener("click", ()=> setAuthTab("signup"));

function authDone(title, sub){
  updateAccountUI();
  document.getElementById("auth-form-wrap").style.display = "none";
  document.getElementById("auth-success").style.display = "block";
  document.getElementById("auth-success-title").textContent = title;
  document.getElementById("auth-success-sub").textContent = sub;
  setTimeout(closeAuth, 1800);
}

document.getElementById("btn-login").addEventListener("click", async ()=>{
  const id = document.getElementById("l-id").value.trim();
  const senha = document.getElementById("l-senha").value;
  if(!id){ setError("l-id","err-l-id","Informe seu e-mail ou CPF."); return; }
  setError("l-id","err-l-id","");
  if(!senha){ setError("l-senha","err-l-senha","Informe sua senha."); return; }
  try{
    const r = await API.post("/auth/login", { identifier:id, password:senha, role:"client" });
    session = r.user;
    authDone("Bem-vindo de volta!", "Você já pode contratar profissionais pelo site.");
  }catch(e){ setError("l-senha","err-l-senha", e.message); }
});
["l-id","l-senha"].forEach(id => document.getElementById(id).addEventListener("keydown", (e)=>{ if(e.key === "Enter") document.getElementById("btn-login").click(); }));

document.getElementById("btn-create-account").addEventListener("click", async ()=>{
  const v = k => document.getElementById("c-" + k).value.trim();
  const nome = v("nome"), cpf = v("cpf"), nasc = v("nasc"), email = v("email"), tel = v("tel");
  const senha = document.getElementById("c-senha").value;
  let ok = true;
  const check = (k, cond, msg) => { if(cond){ setError("c-"+k, "err-c-"+k, msg); ok = false; } else setError("c-"+k, "err-c-"+k, ""); };
  check("nome", nome.split(/\s+/).filter(Boolean).length < 2, "Informe nome e sobrenome.");
  check("cpf", !cpfIsValid(cpf), cpf ? "Esse CPF não é válido. Confira os números digitados." : "Informe seu CPF.");
  check("nasc", !nasc || calcAge(nasc) === null || calcAge(nasc) < 18, nasc ? "É preciso ter 18 anos ou mais." : "Informe sua data de nascimento.");
  check("email", !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "Digite um e-mail válido.");
  check("tel", tel.replace(/\D/g,"").length < 10, "Digite um número com DDD válido.");
  check("senha", !!passwordProblem(senha), passwordProblem(senha));
  if(!ok) return;
  const btn = document.getElementById("btn-create-account");
  btn.disabled = true;
  try{
    const r = await API.post("/auth/register", { role:"client", name:nome, cpf, birthDate:nasc, email, phone:tel, password:senha });
    session = r.user;
    authDone("Conta criada!", "Falta só confirmar seu e-mail (aviso no topo da página).");
  }catch(e){
    if(e.status === 409) setError("c-email","err-c-email", e.message);
    else toast(e.message, true);
  }
  btn.disabled = false;
});

async function logout(){
  try{ await API.post("/auth/logout"); }catch(_){ /* já deslogado */ }
  session = null; clientCtx.convId = null; proCtx.convId = null;
  updateAccountUI();
  document.getElementById("account-menu").classList.remove("open");
  goHome();
}
document.getElementById("link-logout").addEventListener("click", logout);
document.getElementById("link-pro-inbox").addEventListener("click", ()=>{
  document.getElementById("account-menu").classList.remove("open");
  openProArea();
});

// ---------- Excluir conta (LGPD) ----------
document.getElementById("link-delete-account").addEventListener("click", ()=>{
  document.getElementById("account-menu").classList.remove("open");
  document.getElementById("delete-senha").value = "";
  setErrorText("err-delete", "");
  document.getElementById("delete-overlay").classList.add("open");
});
document.getElementById("delete-close").addEventListener("click", ()=> document.getElementById("delete-overlay").classList.remove("open"));
document.getElementById("btn-delete-confirm").addEventListener("click", async ()=>{
  try{
    await API.del("/me", { password: document.getElementById("delete-senha").value });
    document.getElementById("delete-overlay").classList.remove("open");
    session = null; updateAccountUI(); goHome();
    toast("Sua conta foi excluída e seus dados pessoais foram apagados.");
  }catch(e){ setErrorText("err-delete", e.message); }
});

// ---------- Confirmação de e-mail ----------
async function requestCode(){
  const dev = document.getElementById("verify-dev");
  dev.style.display = "none";
  try{
    const r = await API.post("/verify/request", { channel:"email" });
    if(r.devCode){
      dev.innerHTML = `Ambiente de testes: não há envio real de e-mail ainda. Seu código é <strong>${esc(r.devCode)}</strong>.`;
      dev.style.display = "block";
    }
  }catch(e){
    if(/Já verificado/.test(e.message)){ await refreshSession(); document.getElementById("verify-overlay").classList.remove("open"); return; }
    setError("verify-code","err-verify-code", e.message);
  }
}
async function openVerify(){
  if(!session) return;
  document.getElementById("verify-code").value = "";
  setError("verify-code","err-verify-code","");
  document.getElementById("verify-sub").textContent = "Enviamos um código de 6 dígitos para " + session.email + ". Ele vale por 10 minutos.";
  document.getElementById("verify-overlay").classList.add("open");
  requestCode();
}
document.getElementById("btn-verify-open").addEventListener("click", openVerify);
document.getElementById("verify-close").addEventListener("click", ()=> document.getElementById("verify-overlay").classList.remove("open"));
document.getElementById("btn-verify-resend").addEventListener("click", requestCode);
document.getElementById("btn-verify-confirm").addEventListener("click", async ()=>{
  const code = document.getElementById("verify-code").value.trim();
  if(code.length !== 6){ setError("verify-code","err-verify-code","Digite os 6 dígitos."); return; }
  try{
    await API.post("/verify/confirm", { channel:"email", code });
    await refreshSession();
    document.getElementById("verify-overlay").classList.remove("open");
    toast("E-mail confirmado!");
  }catch(e){ setError("verify-code","err-verify-code", e.message); }
});

// ---------- Cadastro de profissional (envio) ----------
async function registerPro(){
  const catIds = Object.keys(signupData.categorias);
  const cats = catIds.map(id => categories.find(c => c.id === id).name);
  const specs = [].concat(...catIds.map(id => [...signupData.categorias[id]]));
  const r = await API.post("/auth/register", {
    role: "pro",
    name: document.getElementById("f-nome").value.trim(),
    cpf: document.getElementById("f-cpf").value,
    birthDate: document.getElementById("f-nasc").value,
    email: document.getElementById("f-email").value.trim(),
    phone: document.getElementById("f-tel").value,
    password: document.getElementById("f-senha").value,
    categories: cats,
    specialties: specs.join(", "),
    city: document.getElementById("f-cidade").value.trim(),
    neighborhood: document.getElementById("f-bairro").value.trim(),
  });
  session = r.user;
  if(signupPhotoFile){
    try{
      const uploadId = await API.upload(signupPhotoFile, "avatar");
      const av = await API.post("/me/avatar", { uploadId });
      session.avatarId = av.avatarId;
    }catch(_){ toast("Cadastro feito, mas a foto de perfil não subiu. Você pode tentar de novo depois.", true); }
    signupPhotoFile = null;
  }
  updateAccountUI();
}

// Cria também uma conta de cliente com os mesmos dados (a pessoa passa a navegar como cliente)
document.getElementById("btn-also-client").addEventListener("click", async ()=>{
  const senha = document.getElementById("also-client-senha").value;
  const problem = !senha ? "Crie uma senha pra essa conta." : passwordProblem(senha);
  if(problem){ setError("also-client-senha","err-also-client-senha", problem); return; }
  setError("also-client-senha","err-also-client-senha","");
  try{
    const r = await API.post("/auth/register", {
      role: "client",
      name: document.getElementById("f-nome").value.trim(),
      cpf: document.getElementById("f-cpf").value,
      birthDate: document.getElementById("f-nasc").value,
      email: document.getElementById("f-email").value.trim(),
      phone: document.getElementById("f-tel").value,
      password: senha,
    });
    session = r.user;
    updateAccountUI();
    document.getElementById("also-client-box").style.display = "none";
    document.getElementById("also-client-done").style.display = "block";
  }catch(e){ setError("also-client-senha","err-also-client-senha", e.message); }
});

// ---------- Início ----------
refreshSession().then(openFromHash);

