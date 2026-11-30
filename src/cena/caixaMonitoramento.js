import {
  Axis,
  Color3,
  Curve3,
  DynamicTexture,
  HemisphericLight,
  Matrix,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  PickingInfo,
  Quaternion,
  StandardMaterial,
  TransformNode,
  Vector3,
} from "@babylonjs/core";
import { GRANDEZA_POR_ID } from "../config/grandezas.js";
import { ESTADOS } from "../config/estados.js";
import { textoValor } from "../ui/sensoresUI.js";
import { criarBalao, desenharEtiqueta } from "./baloes.js";
import { criarPainelMedida, enquadrarAoLado } from "../ui/painelMedida.js";
import { criarDestaque, curvas, pontoDoVoo } from "./destaque.js";
import { criarEmissor } from "../util/emissor.js";

// Caixa do sistema de monitoramento (SENAI São Carlos), presa no eletroduto que passa ao lado do cabeçote, fora
// do torno (sai do piso e sobe até a eletrocalha do teto), virada para o operador. Modelada a partir da foto da
// caixa real: caixa impressa em 3D em PLA cinza com brilho, quatro parafusos na tampa, o LCD 16×2 em cima
// (mostra as leituras) e, embaixo, uma janela que deixa ver a placa do módulo IoT com o ESP32-C3 Super Mini, o
// MPU-6050 (em cima, à esquerda), os resistores, o capacitor, o borne do SCT-013 e os conectores dos sensores.
// Os cabos dos sensores saem do prensa-cabo do tampo do cabeçote numa malha trançada preta que entra por baixo
// da caixa, à esquerda; o cabo do SCT-013 faz o mesmo caminho e entra por baixo, à direita.
// Clicar nela (ou no balão da vibração) traz a caixa para a frente da tela com a tampa aberta (virada para
// cima, presa pelo cabo de 4 vias do LCD) e o painel com os dados da vibração ao lado, com os efeitos da vista
// de perto (destaque.js: arco no voo, pulo e onda na chegada, foco de luz e zoom da cena de trás); arrastar
// gira (com inércia), a roda aproxima, e Esc, um clique fora ou outro clique nela a devolvem.
// Coordenadas em metros. No local da caixa: X = altura da frente (LCD em +X), Y = fundura (face de trás em
// Y = 0, encostada no cano; tampa em +Y) e Z = largura (direita em +Z). Presa no cano, +X aponta para cima,
// +Y para o operador (+Z do mundo) e +Z para a direita dele (+X do mundo); na frente da tela é igual: X para
// cima, Y para quem olha e Z para a direita.
const TOPO_CABECOTE = 1.328; // y do tampo do cabeçote

/**
 * Centro do prensa-cabo do tampo do cabeçote, em coordenadas do mundo (na face do tampo). Por baixo dele, o
 * feixe de cabos dos sensores sobe da canaleta da caixa de engrenagens (compartimentos.js); por cima, a malha
 * trançada sobe até a lateral da caixa.
 */
export const PRENSA_CABO_TAMPO = [-1.3625, TOPO_CABECOTE, 0.268];
const PRENSA_SCT = [-1.335, TOPO_CABECOTE, 0.295]; // prensa-cabo pequeno do cabo do SCT-013, ao lado
// eletroduto (cano de 1/2"): encostado na lateral do cabeçote (porta lateral em x ≈ −1,415), na quina da frente
// (z = 0,33), fora do giro da porta lateral (dobradiça em z = −0,25, raio de 0,555 m); vai do piso até a
// eletrocalha do teto (em x = −2,9 no mundo, a 4,75 m: sala.js)
const ELETRODUTO = { x: -1.46, z: 0.33, yCurva: 4.62, xCalha: -2.9, yCalha: 4.75 };
const R_CANO = 0.0107;

export const CAIXA = {
  posicao: [ELETRODUTO.x, 1.45, ELETRODUTO.z + R_CANO + 0.002], // centro da face de trás, encostada no cano
  altura: 0.1, // X local
  largura: 0.088, // Z local
  fundura: 0.048, // Y local, sem a tampa
  parede: 0.0028,
  tampa: 0.003,
  anguloTampa: -0.96 * Math.PI, // aberta: vira sobre a borda de cima e fica acima, com o lado de dentro à vista
  giroInicial: [-0.38, 0], // inclinação (rad) na frente da tela: em torno do eixo horizontal e do vertical
};

const { altura: W, largura: L, fundura: H, parede: E, tampa: T } = CAIXA;
const DURACAO_ABRIR = 1.1; // s
const DURACAO_FECHAR = 0.75;
const PULO = 0.06; // a caixa cresce 6% e volta, ao terminar de abrir
const PX_POR_M = 4000; // resolução das texturas desenhadas (4 px/mm)
const PX_POR_M_PLACAS = 12000; // placas com letreiro pequeno
const RAIO_ABERTA = 1.05 * W; // m: caixa com a tampa aberta acima (2 W na vertical da tela), para o enquadramento

// presa no cano: X local para cima, Y para o operador (+Z do mundo), Z para a direita dele (+X do mundo)
const ROTACAO_REPOUSO = Quaternion.RotationQuaternionFromAxis(new Vector3(0, 1, 0), new Vector3(0, 0, 1), new Vector3(1, 0, 0));
/** Ponto do mundo em coordenadas locais da caixa no lugar (vale para a rotação acima). */
const paraLocal = ([x, y, z]) => [y - CAIXA.posicao[1], z - CAIXA.posicao[2], x - CAIXA.posicao[0]];

// janela da tampa (local X de baixo e de cima, meia largura em Z), medida na foto
const JANELA = { baixo: -0.0409, cima: 0.002, z: 0.0353 };
const Y_PLACA = E + 0.0046; // face de cima da placa branca (sobre espaçadores)
const PLACA = { x: -0.0215, z: 0.0127, altura: 0.033, largura: 0.0382 }; // placa do módulo IoT
const ESP = { x: -0.0197, z: 0.0124 }; // ESP32-C3 Super Mini, USB-C para cima
const MPU = { x: -0.001, z: -0.0214, y: E + 0.0065 }; // MPU-6050 (o sensor de vibração), pinos em baixo
const MALHA = { y: 0.024, z: -0.02 }; // furo da malha dos cabos na parede de baixo (à esquerda), com prensa-cabo
const SCT = { y: 0.018, z: 0.0265 }; // furo do cabo do SCT-013 na parede de baixo (à direita)
const Y_CANO = -(R_CANO + 0.002); // centro do cano, atrás da caixa
const DISPLAY = { x: -0.0148, z: 0.001 }; // conector do LCD na placa (4 vias na vertical)

/**
 * Caixa clicável presa no cano do cabeçote. Emite "estado" (aberta na frente da tela ou não).
 * Chamar depois de criarSelecao (registra os cliques nela).
 */
export function criarCaixaMonitoramento({ scene, camera, selecao, fluxo, config }) {
  const eventos = criarEmissor();
  const engine = scene.getEngine();
  const canvas = engine.getRenderingCanvas();

  const raiz = new TransformNode("caixaMonitoramento", scene);
  const dobradica = new TransformNode("caixaMonitoramento_dobradica", scene);
  dobradica.parent = raiz;
  dobradica.position.set(W / 2, H, 0);

  const pecas = criarPecas(scene);
  montarCorpo(pecas, raiz);
  const lcd = montarTampa(pecas, dobradica);
  dobradica.computeWorldMatrix(true); // a mescla grava as peças na posição do mundo
  mesclarPorMaterial(raiz);
  mesclarPorMaterial(dobradica);
  const cabo = criarCaboLcd(scene, raiz, pecas);

  raiz.position.set(...CAIXA.posicao);
  raiz.rotationQuaternion = ROTACAO_REPOUSO.clone();
  const malhas = raiz.getChildMeshes(false);
  const chamada = criarChamadaVibracao(scene, raiz); // fora de `malhas`: não é clicável nem muda de grupo
  // com a caixa no lugar, o balão da vibração fica acima dela (grande e vermelho, como os dos outros
  // sensores); clicar nele traz a caixa para a frente da tela
  const topoCaixa = new Vector3(CAIXA.posicao[0], CAIXA.posicao[1] + W / 2, CAIXA.posicao[2] + H + T);
  const balao = criarBalao(scene, { nome: "caixaMonitoramento_vibracao", ancora: topoCaixa.add(new Vector3(0, 0.1, 0)) });
  const linhaBalao = MeshBuilder.CreateLines("caixaMonitoramento_linhaBalao", { points: [balao.ancora, topoCaixa] }, scene);
  linhaBalao.color = new Color3(1, 0.35, 0.35);
  linhaBalao.isPickable = false;
  let balaoVisivel = true; // botão de rótulos do painel de RV

  // cano, abraçadeiras, prensa-cabos do tampo e cabos de fora: ficam no torno quando a caixa sai do lugar
  const base = new TransformNode("caixaMonitoramento_base", scene);
  base.position.set(...CAIXA.posicao);
  base.rotationQuaternion = ROTACAO_REPOUSO.clone();
  montarSuporte(pecas, base);

  // luz só da caixa, vinda do lado de quem olha: acende enquanto ela está na frente da tela
  const luz = new HemisphericLight("luzCaixaMonitoramento", new Vector3(0, 1, 0), scene);
  luz.includedOnlyMeshes = malhas;
  luz.specular = Color3.Black();
  luz.intensity = 0;

  // fundo escurecido atrás da caixa aberta (clicar nele fecha), foco de luz, onda, zoom da cena de trás e o
  // arrastar / rolar suaves
  const destaque = criarDestaque(scene, {
    nome: "caixaMonitoramento",
    camera,
    selecao,
    aoClicarFundo: () => fechar(),
    aoFechar: () => fechar(),
    limiteInclinacao: 1.3,
  });

  // ---------- painel com os dados da vibração (o MPU-6050 fica aqui), ao lado da caixa aberta
  const painel = criarPainelMedida({ fluxo, config, aoFechar: () => fechar() });
  const mostrarPainel = () =>
    painel.mostrar({
      id: "vibracao",
      titulo: "Sistema de monitoramento",
      subtitulo: "Sensor de vibração: acelerômetro MPU-6050",
      descricao:
        "Placa do módulo IoT com o ESP32-C3, o acelerômetro MPU-6050 (o sensor de vibração, a placa azul em cima, à esquerda), o borne do SCT-013 e os conectores do MAX6675 e do encoder. Na tampa, o LCD 16×2 mostra as leituras.",
    });

  // ---------- estado: k = 0 presa no cano, 1 aberta na frente da tela
  let k = 0;
  let alvo = 0;
  let kAplicado = -1;
  let grupo = 0;
  let cameraSolta = false;
  const repouso = { posicao: raiz.position.clone(), rotacao: raiz.rotationQuaternion.clone() };

  const dica = {
    id: "caixaMonitoramento",
    get nome() {
      return alvo ? "Sistema de monitoramento: clique para fechar" : "Sistema de monitoramento: clique para abrir";
    },
    malhas,
  };
  for (const m of malhas) {
    m.enablePointerMoveEvents = true; // sem isto o "move" atravessa a caixa e mostra a dica do que está atrás
    selecao.registrarClicavel(m, () => alternar(), dica);
  }
  selecao.registrarClicavel(balao.malha, () => abrir(), dica);

  // o ponteiro parado não gera "move": a dica some quando a caixa sai do lugar e, no fim do voo,
  // é refeita para o que ficou sob o ponteiro (o texto dela muda entre abrir e fechar)
  let tipoPonteiro = "";
  function refazerDica(repicar) {
    if (tipoPonteiro !== "mouse" && tipoPonteiro !== "pen") return;
    const init = { pointerType: tipoPonteiro };
    scene.simulatePointerMove(new PickingInfo(), init);
    if (repicar) scene.simulatePointerMove(scene.pick(scene.pointerX, scene.pointerY, scene.pointerMovePredicate), init);
  }

  function abrir() {
    if (alvo === 1) return;
    alvo = 1;
    destaque.ativar(true, CAIXA.giroInicial);
    // a câmera orbital fica parada; arrastar passa a girar a caixa
    if (scene.activeCamera === camera && camera.inputs.attachedToElement) {
      camera.inertialAlphaOffset = camera.inertialBetaOffset = camera.inertialRadiusOffset = 0;
      camera.detachControl();
      cameraSolta = true;
    }
    mostrarPainel();
    refazerDica(false);
    eventos.emitir("estado", true);
  }

  function fechar({ imediato = false } = {}) {
    if (alvo === 0 && (!imediato || k === 0)) return;
    alvo = 0;
    if (imediato) k = 0;
    if (cameraSolta) {
      camera.attachControl(canvas, true); // como em cena.js
      cameraSolta = false;
    }
    destaque.ativar(false);
    painel.esconder();
    refazerDica(false);
    eventos.emitir("estado", false);
  }

  const alternar = () => (alvo === 1 ? fechar() : abrir());

  scene.onPointerObservable.add((pi) => {
    tipoPonteiro = pi.event.pointerType ?? tipoPonteiro; // a roda (WheelEvent) não tem tipo
  });

  // ---------- pose na frente da tela, recalculada a cada quadro (acompanha a câmera)
  const suave = curvas.suave;
  const limitar = (t) => Math.max(0, Math.min(1, t));
  const tmp = { centro: Vector3.Zero(), deslocamento: Vector3.Zero() };

  function poseNaTela(kTampa) {
    // caixa aberta ocupando ~58% da altura da vista, com o painel dos dados ao lado (painelMedida.js)
    const q = enquadrarAoLado({ scene, camera, raio: RAIO_ABERTA, painel });
    const { direita, cima, paraCamera, centro } = q;
    const giro = destaque.giro;
    tmp.centro.copyFrom(centro);

    // eixos da caixa: X para cima, Y (tampa) para quem olha, Z para a direita; depois o giro do arrasto
    const r = Matrix.RotationAxis(direita, giro[0]).multiply(Matrix.RotationAxis(cima, giro[1]));
    const rotacao = Quaternion.RotationQuaternionFromAxis(
      Vector3.TransformNormal(cima, r),
      Vector3.TransformNormal(paraCamera, r),
      Vector3.TransformNormal(direita, r),
    );
    // gira em torno do centro do conjunto (caixa + tampa aberta), não da face de trás
    const escala = destaque.zoom;
    new Vector3((W / 2) * kTampa, H / 2, 0).scale(escala).rotateByQuaternionToRef(rotacao, tmp.deslocamento);
    const posicao = tmp.centro.subtract(tmp.deslocamento);
    luz.direction.copyFrom(paraCamera);
    return { posicao, rotacao, escala, q };
  }

  scene.onBeforeRenderObservable.add(() => {
    const dt = Math.min(0.1, engine.getDeltaTime() / 1000);
    if (k !== alvo) {
      k = alvo ? Math.min(1, k + dt / DURACAO_ABRIR) : Math.max(0, k - dt / DURACAO_FECHAR);
      if (k === alvo) refazerDica(true);
    }
    if (k === kAplicado && k === 0) return;
    kAplicado = k;
    destaque.passo(dt);

    // no cano: desenho normal; fora dele, por cima de tudo (inclusive dos rótulos)
    const g = k > 0 ? 2 : 0;
    if (g !== grupo) {
      grupo = g;
      for (const m of malhas) m.renderingGroupId = g;
    }
    // voo de ida até 70% do tempo; a tampa abre a partir da metade (na volta, fecha antes de voar)
    const kVoo = suave(limitar(k / 0.7));
    const kTampa = suave(limitar((k - 0.5) / 0.5));
    chamada.raiz.setEnabled(kTampa === 1); // a etiqueta só aparece com a caixa parada na frente da tela
    balao.mostrar(k === 0 && balaoVisivel); // e o balão de cima, só com ela no lugar
    linhaBalao.setEnabled(k === 0 && balaoVisivel);
    if (k === 0) {
      raiz.position.copyFrom(repouso.posicao);
      raiz.rotationQuaternion.copyFrom(repouso.rotacao);
      raiz.scaling.setAll(1);
      destaque.atualizar({ k: 0 });
    } else {
      const p = poseNaTela(kTampa);
      // voo em arco, crescendo por igual na tela (destaque.js)
      pontoDoVoo(scene.activeCamera.globalPosition, repouso.posicao, p.posicao, kVoo, p.q, raiz.position);
      Quaternion.SlerpToRef(repouso.rotacao, p.rotacao, kVoo, raiz.rotationQuaternion);
      const pulo = alvo === 1 ? 1 + PULO * curvas.pulo(k, 0.75) : 1; // quando a tampa termina de abrir
      raiz.scaling.setAll((1 + (p.escala - 1) * kVoo) * pulo);
      destaque.atualizar({ q: p.q, raio: RAIO_ABERTA * p.escala, k: kVoo, abrindo: alvo === 1 });
      if (alvo === 1) {
        painel.posicionar(p.q.tela, p.escala);
        if (kTampa > 0.5) painel.revelar();
      }
    }
    luz.intensity = 0.45 * kVoo;
    const angulo = CAIXA.anguloTampa * kTampa;
    if (dobradica.rotation.z !== angulo) {
      dobradica.rotation.z = angulo;
      cabo.atualizar(angulo);
    }
  });

  // ---------- LCD: leituras atuais, em páginas (como no firmware: "Corrente: 0.5 A" / "Vibra: 0.21 mm/s")
  const PAGINAS = [
    [["Corrente", "corrente", "A"], ["Vibra", "vibracao", "mm/s"]],
    [["Oleo", "oleo", "%"], ["Rot", "rotacao", "rpm"]],
  ];
  function textoLcd(id) {
    const e = fluxo.estado(id);
    if (e.estado === "semDados" || e.valor === null || e.valor === undefined) return "--";
    if (id === "oleo" && config.grandezas.oleo?.sensor === "boia") return e.valor >= 0.5 ? "OK" : "BAIXO";
    return e.valor.toFixed(GRANDEZA_POR_ID[id].casas);
  }
  function linhaLcd(item) {
    if (!item) return "SENAI Sao Carlos";
    const [rotulo, id, unidade] = item;
    const valor = textoLcd(id);
    const fim = valor === "--" || valor === "OK" || valor === "BAIXO" ? valor : `${valor} ${unidade}`;
    return `${rotulo}: ${fim}`.slice(0, 16);
  }
  const atualizarLcd = () => {
    const pagina = PAGINAS[Math.floor(performance.now() / 3000) % PAGINAS.length];
    lcd.escrever(pagina.map(linhaLcd));
  };
  setInterval(atualizarLcd, 500);

  // ---------- etiqueta do sensor de vibração (MPU-6050) com a leitura atual, como as dos compartimentos
  const atualizarChamada = () => {
    const e = fluxo.estado("vibracao");
    const estado = ESTADOS[e.estado] ?? ESTADOS.semDados;
    const tv = textoValor(config, "vibracao", e.valor);
    chamada.atualizar(estado, tv);
    balao.atualizar(GRANDEZA_POR_ID.vibracao, estado, tv, "Sensor de vibração");
  };
  setInterval(atualizarChamada, 250);
  atualizarChamada();
  atualizarLcd();

  return {
    raiz,
    sensores: ["vibracao"], // medições cujo sensor fica aqui (MPU-6050)
    /** Mostra ou esconde o balão de cima da caixa (botão de rótulos do painel de RV). */
    mostrarEtiqueta(visivel) {
      balaoVisivel = visivel;
      balao.mostrar(visivel && k === 0);
      linhaBalao.setEnabled(visivel && k === 0);
    },
    abrir,
    fechar,
    alternar,
    get aberta() {
      return alvo === 1;
    },
    on: eventos.on,
  };
}

// ---------- peças

function criarPecas(scene) {
  // PBR, como as peças do torno.glb: a iluminação do ambiente vale também para a caixa
  const materiais = new Map();
  const material = (hex, { metal = 0, rugosidade = 0.6 } = {}) => {
    const chave = `${hex}|${metal}|${rugosidade}`;
    if (!materiais.has(chave)) {
      const m = new PBRMaterial(`caixaMonitoramento_${hex}`, scene);
      m.albedoColor = Color3.FromHexString(hex).toLinearSpace();
      m.metallic = metal;
      m.roughness = rugosidade;
      materiais.set(chave, m);
    }
    return materiais.get(chave);
  };
  // PLA cinza com glitter (corpo e tampa)
  let glitter = null;
  const posicionar = (m, pai, mat, [x, y, z]) => {
    m.material = mat;
    m.parent = pai;
    m.position.set(x, y, z);
    return m;
  };
  return {
    scene,
    material,
    get glitter() {
      if (!glitter) {
        const tex = new DynamicTexture("tex_caixaMonitoramento_glitter", { width: 512, height: 512 }, scene, true);
        const ctx = tex.getContext();
        ctx.fillStyle = "#8e9399";
        ctx.fillRect(0, 0, 512, 512);
        ruido(ctx, 512, 512, 14000, ["rgba(255,255,255,0.75)", "rgba(55,58,64,0.5)", "rgba(205,210,218,0.6)"]);
        tex.update();
        glitter = new PBRMaterial("caixaMonitoramento_glitter", scene);
        glitter.albedoTexture = tex;
        glitter.metallic = 0.25;
        glitter.roughness = 0.5;
      }
      return glitter;
    },
    bloco: (pai, [w, h, d], mat, pos) =>
      posicionar(MeshBuilder.CreateBox("caixaMonitoramento_peca", { width: w, height: h, depth: d }, scene), pai, mat, pos),
    /** cilindro com o eixo em x, y ou z */
    cilindro(pai, d, h, mat, pos, eixo = "y", lados = 20) {
      const m = MeshBuilder.CreateCylinder("caixaMonitoramento_peca", { diameter: d, height: h, tessellation: lados }, scene);
      if (eixo === "x") m.rotation.z = Math.PI / 2;
      if (eixo === "z") m.rotation.x = Math.PI / 2;
      return posicionar(m, pai, mat, pos);
    },
    /** cabo passando pelos pontos (curva suave); `raio` pode ser uma função (radiusFunction) */
    cabo(pai, pontos, raio, mat, nome = "caixaMonitoramento_cabo") {
      const caminho = Curve3.CreateCatmullRomSpline(pontos.map((p) => new Vector3(...p)), 8).getPoints();
      const opcoes = typeof raio === "function" ? { radiusFunction: raio } : { radius: raio };
      const m = MeshBuilder.CreateTube(nome, { path: caminho, ...opcoes, tessellation: 10, cap: Mesh.CAP_ALL }, scene);
      m.material = mat;
      m.parent = pai;
      return m;
    },
    /** imagem desenhada em canvas numa face voltada para +Y: topo do desenho em +X, direita em +Z */
    adesivo(pai, nome, [comprimento, largura], pos, desenhar, { brilho = false, metal = 0, rugosidade = 0.55, pxPorM = PX_POR_M } = {}) {
      const w = Math.round(comprimento * pxPorM);
      const h = Math.round(largura * pxPorM);
      const tex = new DynamicTexture(`tex_${nome}`, { width: w, height: h }, scene, true);
      const ctx = tex.getContext();
      // o plano fica com a largura em -Z: desenha invertido na horizontal para a direita do desenho cair em +Z
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      desenhar(ctx, w, h);
      ctx.restore();
      tex.update();
      let mat;
      if (brilho) {
        mat = new StandardMaterial(`mat_${nome}`, scene);
        mat.diffuseTexture = tex;
        mat.emissiveTexture = tex;
        mat.disableLighting = true; // tela com luz de fundo: a cor final é a da textura
      } else {
        mat = new PBRMaterial(`mat_${nome}`, scene);
        mat.albedoTexture = tex;
        mat.metallic = metal;
        mat.roughness = rugosidade;
      }
      const plano = MeshBuilder.CreatePlane(nome, { width: comprimento, height: largura }, scene);
      // face visível do plano (-Z local) para +Y; altura do plano em +X
      plano.rotationQuaternion = Quaternion.RotationQuaternionFromAxis(new Vector3(0, 0, -1), Axis.X, new Vector3(0, -1, 0));
      plano.unicoNaMescla = true;
      posicionar(plano, pai, mat, pos);
      return { plano, tex, ctx, w, h };
    },
  };
}

function montarCorpo(p, raiz) {
  const cinza = p.glitter;
  const furo = p.material("#141618", { rugosidade: 0.9 });
  const branco = p.material("#e8e6df", { rugosidade: 0.7 });
  const verde = p.material("#2aa64b", { rugosidade: 0.45 });
  const metal = p.material("#c4c8cd", { metal: 1, rugosidade: 0.35 });
  const preto = p.material("#1b1d20", { rugosidade: 0.45 });
  const azul = p.material("#1f56b8", { rugosidade: 0.45 });
  const bege = p.material("#cfae7c", { rugosidade: 0.6 });
  const caboBranco = p.material("#eceae4", { rugosidade: 0.5 });
  const caboCinza = p.material("#8b9096", { rugosidade: 0.5 });
  const fio = (hex) => p.material(hex, { rugosidade: 0.5 });
  const cores = ["#d23b2a", "#141619", "#f0c419", "#2e9e48"].map(fio);

  // corpo: fundo, paredes e torres dos parafusos da tampa nos cantos
  p.bloco(raiz, [W, E, L], cinza, [0, E / 2, 0]);
  for (const s of [-1, 1]) {
    p.bloco(raiz, [E, H - E, L], cinza, [s * (W / 2 - E / 2), E + (H - E) / 2, 0]);
    p.bloco(raiz, [W - 2 * E, H - E, E], cinza, [0, E + (H - E) / 2, s * (L / 2 - E / 2)]);
    for (const t of [-1, 1]) p.cilindro(raiz, 0.0075, H - E, cinza, [s * (W / 2 - 0.0045), E + (H - E) / 2, t * (L / 2 - 0.0045)]);
  }
  // suporte atrás, encostado no cano
  p.bloco(raiz, [0.06, 0.002, 0.026], cinza, [0, -0.001, 0]);
  // furos na parede de baixo: malha dos cabos e cabo do SCT-013
  p.cilindro(raiz, 0.011, E + 0.0006, furo, [-W / 2 + E / 2, MALHA.y, MALHA.z], "x");
  p.cilindro(raiz, 0.0065, E + 0.0006, furo, [-W / 2 + E / 2, SCT.y, SCT.z], "x");

  // placa branca do módulo IoT, sobre espaçadores, com três parafusos
  const yEspacador = (Y_PLACA - 0.0016 - E) / 2 + E;
  const parafusos = [[-0.0079, -0.0035], [-0.0076, 0.0289], [-0.0362, 0.0289]];
  for (const [x, z] of parafusos) {
    p.cilindro(raiz, 0.004, Y_PLACA - 0.0016 - E, preto, [x, yEspacador, z]);
    p.cilindro(raiz, 0.0035, 0.0012, metal, [x, Y_PLACA + 0.0006, z]);
  }
  p.bloco(raiz, [PLACA.altura, 0.0016, PLACA.largura], branco, [PLACA.x, Y_PLACA - 0.0008, PLACA.z]);
  p.adesivo(raiz, "caixaMonitoramento_placa", [PLACA.largura, PLACA.altura], [PLACA.x, Y_PLACA + 0.00012, PLACA.z], desenharPlaca, {
    pxPorM: PX_POR_M_PLACAS,
  });

  // bornes de 2 vias (passo de 5,08 mm); `sentido` = lado por onde entram os fios. Devolve as duas entradas.
  const SENTIDOS = { "-x": [-1, 0, 0], "+x": [1, 0, 0], "-z": [0, 0, -1], "+z": [0, 0, 1] };
  function borne(x, z, sentido, { passo = 0.00508, altura = 0.0098, y0 = Y_PLACA } = {}) {
    const emX = sentido[1] === "x";
    const fundura = 0.0076;
    p.bloco(raiz, emX ? [fundura, altura, 2 * passo] : [2 * passo, altura, fundura], verde, [x, y0 + altura / 2, z]);
    const [sx, , sz] = SENTIDOS[sentido];
    return [-0.5, 0.5].map((i) => {
      const [xi, zi] = emX ? [x, z + i * passo] : [x + i * passo, z];
      p.cilindro(raiz, passo * 0.62, 0.0006, metal, [xi, y0 + altura + 0.0003, zi]);
      const ponto = [xi + sx * (fundura / 2 + 0.0002), y0 + 0.003, zi + sz * (fundura / 2 + 0.0002)];
      p.bloco(raiz, emX ? [0.0006, 0.0032, passo * 0.62] : [passo * 0.62, 0.0032, 0.0006], furo, ponto);
      return ponto;
    });
  }
  // conector Dupont preto de n vias; `sentido` = lado por onde entram os fios. Devolve as entradas.
  function conector(x, y, z, n, sentido, comprimento = 0.0085) {
    const passo = 0.00254;
    const [sx, sy, sz] = { "-x": [-1, 0, 0], "-z": [0, 0, -1], "+y": [0, 1, 0] }[sentido];
    // as vias ficam enfileiradas em Z (fios por -x) ou em X (fios por -z ou +y)
    const emZ = sentido === "-x";
    const tam = emZ ? [0.0025, comprimento, n * passo] : sentido === "-z" ? [n * passo, 0.0025, comprimento] : [n * passo, comprimento, 0.0025];
    p.bloco(raiz, tam, preto, [x, y, z]);
    return Array.from({ length: n }, (_, i) => {
      const d = (i - (n - 1) / 2) * passo;
      const base = emZ ? [x, y - comprimento / 2 + 0.003, z + d] : [x - d, y, z];
      return [base[0] + sx * (tam[0] / 2 + 0.0002), base[1] + sy * (tam[1] / 2 + 0.0002), base[2] + sz * (tam[2] / 2 + 0.0002)];
    });
  }

  // ESP32-C3 Super Mini (USB-C para +X), com as barras de pinos
  const yEsp = Y_PLACA + 0.0026;
  p.bloco(raiz, [0.0225, 0.0012, 0.018], preto, [ESP.x, yEsp, ESP.z]);
  for (const s of [-1, 1]) p.bloco(raiz, [0.0203, 0.0022, 0.0025], preto, [ESP.x, Y_PLACA + 0.0011, ESP.z + s * 0.0075]);
  p.adesivo(raiz, "caixaMonitoramento_esp32", [0.018, 0.0225], [ESP.x, yEsp + 0.00061, ESP.z], desenharEsp32, { pxPorM: PX_POR_M_PLACAS });
  p.bloco(raiz, [0.0074, 0.0032, 0.009], metal, [ESP.x + 0.0225 / 2 - 0.0027, yEsp + 0.0022, ESP.z]);
  for (const s of [-1, 1]) p.bloco(raiz, [0.0034, 0.0014, 0.0024], branco, [ESP.x + 0.0045, yEsp + 0.0013, ESP.z + s * 0.005]);

  // resistores, capacitor eletrolítico e o borne do SCT-013 (fios cinza descendo)
  for (const x of [-0.0148, -0.0174, -0.02]) p.cilindro(raiz, 0.0022, 0.0062, bege, [x, Y_PLACA + 0.0013, 0.0262], "z", 12);
  p.cilindro(raiz, 0.004, 0.0065, preto, [-0.0108, Y_PLACA + 0.00325, 0.0266], "y", 16);
  p.cilindro(raiz, 0.0034, 0.0003, metal, [-0.0108, Y_PLACA + 0.0066, 0.0266], "y", 16);
  const sct = borne(-0.0264, 0.0265, "-x");

  // conectores: MPU-6050 (deitado, à esquerda da placa), LCD (em pé, ao lado do ESP32) e, embaixo, os dos sensores
  const entradasMpu = conector(-0.0145, Y_PLACA + 0.00125, -0.011, 4, "-z", 0.014);
  conector(DISPLAY.x, Y_PLACA + 0.00425, DISPLAY.z, 4, "+y");
  const sensoresA = conector(-0.034, Y_PLACA + 0.00425, 0.002, 4, "-x");
  const sensoresB = conector(-0.034, Y_PLACA + 0.00425, 0.0145, 4, "-x");

  // MPU-6050 (GY-521) sobre dois espaçadores, com a barra de pinos na borda de baixo e o LED verde aceso
  p.bloco(raiz, [0.016, 0.0016, 0.021], azul, [MPU.x, MPU.y, MPU.z]);
  for (const s of [-1, 1]) p.cilindro(raiz, 0.003, MPU.y - E, preto, [MPU.x + 0.0055, E + (MPU.y - E) / 2, MPU.z + s * 0.0085]);
  p.bloco(raiz, [0.0025, 0.0025, 0.0203], preto, [MPU.x - 0.0065, MPU.y - 0.00205, MPU.z]);
  p.adesivo(raiz, "caixaMonitoramento_mpu6050", [0.021, 0.016], [MPU.x, MPU.y + 0.0009, MPU.z], desenharMpu6050, { pxPorM: PX_POR_M_PLACAS });
  const matLed = new StandardMaterial("caixaMonitoramento_ledMpu", p.scene);
  matLed.emissiveColor = new Color3(0.25, 1, 0.35);
  matLed.disableLighting = true;
  p.bloco(raiz, [0.0012, 0.0006, 0.0018], matLed, [MPU.x - 0.0022, MPU.y + 0.0011, MPU.z + 0.0058]);

  // fios do MPU-6050 (VCC, GND, SCL, SDA): descem em laço pela esquerda e voltam ao conector da placa
  ["#c62828", "#141619", "#f2c51c", "#ef7d1a"].forEach((hex, i) => {
    const z = MPU.z + (i - 3.5) * 0.00254;
    const ate = entradasMpu[i];
    p.cabo(
      raiz,
      [
        [MPU.x - 0.0065, MPU.y - 0.0035, z],
        [MPU.x - 0.012, MPU.y - 0.004, z - 0.002],
        [-0.03, 0.011 + i * 0.0012, -0.0365 + i * 0.0016],
        [-0.035, 0.0115, -0.029],
        [-0.025, 0.0105, -0.022],
        [ate[0], ate[1], ate[2] - 0.004],
        ate,
      ],
      0.0007,
      fio(hex),
    );
  });

  // fios coloridos da ponta do cabo até a entrada de cada via (chegando de frente, 4 mm antes)
  const condutores = (de, ate, sentido) =>
    ate.forEach((pt, i) => {
      const frente = pt.map((c, j) => c + SENTIDOS[sentido][j] * 0.004);
      p.cabo(raiz, [de, [(de[0] + frente[0]) / 2, de[1] + 0.002, (de[2] + frente[2]) / 2], frente, pt], 0.0007, cores[i % cores.length]);
    });

  // prensa-cabo da malha na parede de baixo; de dentro, dois cabos brancos sobem em laço e voltam aos conectores
  p.cilindro(raiz, 0.018, 0.003, preto, [-W / 2 - 0.0015, MALHA.y, MALHA.z], "x", 6); // porca de fora
  p.cilindro(raiz, 0.0145, 0.007, preto, [-W / 2 - 0.0065, MALHA.y, MALHA.z], "x", 20); // cúpula
  p.cilindro(raiz, 0.018, 0.0025, preto, [-W / 2 + E + 0.00125, MALHA.y, MALHA.z], "x", 6); // contraporca de dentro
  const entrada = (z) => [[-W / 2 + E - 0.001, MALHA.y, z], [-W / 2 + E + 0.007, MALHA.y, z]];
  const fimA = [-0.0405, Y_PLACA - 0.0004, -0.012];
  p.cabo(raiz, [...entrada(MALHA.z - 0.002), [-0.03, 0.02, -0.032], [-0.036, 0.012, -0.024], fimA], 0.0023, caboBranco);
  condutores(fimA, sensoresA, "-x");
  const fimB = [-0.0428, Y_PLACA - 0.0004, 0.005];
  p.cabo(raiz, [...entrada(MALHA.z + 0.002), [-0.026, 0.022, -0.036], [-0.04, 0.013, -0.028], [-0.0435, 0.008, -0.01], fimB], 0.0021, caboBranco);
  condutores(fimB, sensoresB, "-x");

  // fios cinza do SCT-013: do borne até o furo da parede de baixo, por onde sai o cabo preto
  for (const pt of sct) {
    p.cabo(raiz, [pt, [pt[0] - 0.004, pt[1], pt[2]], [-0.0405, 0.012, pt[2]], [-0.046, SCT.y - 0.002, SCT.z], [-W / 2 + E - 0.001, SCT.y, SCT.z]], 0.0015, caboCinza);
  }
  p.cilindro(raiz, 0.009, 0.004, preto, [-W / 2 - 0.002, SCT.y, SCT.z], "x", 6); // prensa-cabo de baixo
}

/**
 * Eletroduto galvanizado ao lado do torno (do piso até a eletrocalha do teto), abraçadeiras, prensa-cabos do
 * tampo do cabeçote e os cabos de fora da caixa (malha dos sensores e cabo do SCT-013).
 */
function montarSuporte(p, base) {
  const aco = p.material("#a3a9b0", { metal: 1, rugosidade: 0.42 });
  const preto = p.material("#1b1d20", { rugosidade: 0.45 });
  const { x, z, yCurva, xCalha, yCalha } = ELETRODUTO;
  const caminho = caminhoComCurvas([[x, 0, z], [x, yCurva, z], [xCalha, yCurva, z], [xCalha, yCalha, z]], 0.08);
  const eletroduto = MeshBuilder.CreateTube("caixaMonitoramento_eletroduto", { path: caminho, radius: R_CANO, tessellation: 20 }, p.scene);
  eletroduto.material = aco;
  eletroduto.isPickable = false;
  p.cilindro(null, 0.07, 0.006, aco, [x, 0.003, z], "y", 32).isPickable = false; // flange no piso
  for (const y of [0.9, 2.9]) p.cilindro(null, 0.029, 0.032, aco, [x, y, z], "y", 24).isPickable = false; // luvas
  p.cilindro(base, 0.029, 0.032, aco, [-W / 2 - 0.08, Y_CANO, 0], "x", 24); // luva abaixo da caixa
  for (const x of [-0.03, 0.03]) {
    const anel = MeshBuilder.CreateTorus("caixaMonitoramento_abracadeira", { diameter: 2 * R_CANO + 0.003, thickness: 0.003, tessellation: 24 }, p.scene);
    anel.rotation.z = Math.PI / 2;
    anel.position.set(x, Y_CANO, 0);
    anel.material = aco;
    anel.parent = base;
  }

  // prensa-cabos no tampo do cabeçote (por baixo sobem os cabos dos sensores e o do SCT-013); de lá, a malha
  // trançada e o cabo do SCT-013 passam por cima da borda do cabeçote, fazem a barriga e sobem até a caixa
  const [px, py, pz] = paraLocal(PRENSA_CABO_TAMPO);
  p.cilindro(base, 0.017, 0.003, preto, [px + 0.0015, py, pz], "x", 6);
  p.cilindro(base, 0.0135, 0.0075, preto, [px + 0.00375, py, pz], "x");
  p.cabo(
    base,
    [
      [-W / 2 - 0.0095, MALHA.y, MALHA.z],
      [-W / 2 - 0.025, MALHA.y, MALHA.z],
      [-0.098, 0.016, 0.025],
      [-0.096, -0.03, 0.075],
      [px + 0.024, py, pz],
      [px + 0.006, py, pz],
    ],
    // malha trançada: o raio sobe e desce a cada 2 mm do caminho
    (_, d) => 0.0055 + 0.0005 * Math.abs(Math.sin((d * Math.PI) / 0.002)),
    p.material("#202326", { rugosidade: 0.5 }),
    "caixaMonitoramento_malha",
  );
  const [sx, sy, sz] = paraLocal(PRENSA_SCT);
  p.cabo(
    base,
    [
      [-W / 2 - 0.004, SCT.y, SCT.z],
      [-W / 2 - 0.022, SCT.y, SCT.z + 0.003],
      [-0.09, 0.008, 0.07],
      [sx + 0.02, sy, sz],
      [sx + 0.005, sy, sz],
    ],
    0.0021,
    preto,
  );
  p.cilindro(base, 0.012, 0.0025, preto, [sx + 0.00125, sy, sz], "x", 6);
  p.cilindro(base, 0.009, 0.005, preto, [sx + 0.004, sy, sz], "x");

  for (const m of base.getChildMeshes(false)) m.isPickable = false;
}

/** Caminho reto pelos pontos, com as quinas arredondadas (curvas do eletroduto). */
function caminhoComCurvas(pontos, raio) {
  const v = pontos.map((q) => new Vector3(...q));
  const caminho = [v[0]];
  for (let i = 1; i < v.length - 1; i++) {
    const antes = v[i].subtract(v[i - 1]).normalize();
    const depois = v[i + 1].subtract(v[i]).normalize();
    caminho.push(...Curve3.CreateQuadraticBezier(v[i].subtract(antes.scale(raio)), v[i], v[i].add(depois.scale(raio)), 10).getPoints());
  }
  caminho.push(v[v.length - 1]);
  return caminho;
}

/** Tampa com o LCD e a janela da placa, filha da dobradiça (borda de cima). Devolve o LCD. */
function montarTampa(p, dobradica) {
  const cinza = p.glitter;
  const preto = p.material("#141619", { rugosidade: 0.4 });
  const furo = p.material("#141618", { rugosidade: 0.9 });
  const metal = p.material("#cfd3d8", { metal: 1, rugosidade: 0.3 });
  const verdePcb = p.material("#1e7a3c", { rugosidade: 0.45 });
  const azul = p.material("#2058c9", { rugosidade: 0.4 });
  const xLcd = -0.026; // centro do LCD: 26 mm da borda de cima
  const jc = JANELA.cima - W / 2; // janela em coordenadas da dobradiça
  const jb = JANELA.baixo - W / 2;

  // tampa: parte de cima (LCD), faixa de baixo e as laterais da janela
  p.bloco(dobradica, [-jc, T, L], cinza, [jc / 2, T / 2, 0]);
  p.bloco(dobradica, [W + jb, T, L], cinza, [(jb - W) / 2, T / 2, 0]);
  for (const s of [-1, 1]) p.bloco(dobradica, [jc - jb, T, L / 2 - JANELA.z], cinza, [(jc + jb) / 2, T / 2, (s * (L / 2 + JANELA.z)) / 2]);
  // parafusos Phillips nos cantos
  for (const x of [-0.0045, -(W - 0.0045)]) {
    for (const s of [-1, 1]) {
      const z = s * (L / 2 - 0.0045);
      p.cilindro(dobradica, 0.0055, 0.001, metal, [x, T + 0.0005, z]);
      p.bloco(dobradica, [0.0032, 0.0003, 0.0006], furo, [x, T + 0.00105, z]);
      p.bloco(dobradica, [0.0006, 0.0003, 0.0032], furo, [x, T + 0.00105, z]);
    }
  }
  // LCD: moldura preta no recorte da tampa e o vidro com a imagem
  p.bloco(dobradica, [0.0254, 0.0006, 0.0712], preto, [xLcd, T + 0.0003, 0]);
  const tela = p.adesivo(dobradica, "caixaMonitoramento_lcd", [0.0645, 0.0165], [xLcd, T + 0.0007, 0], () => {}, { brilho: true });

  // lado de dentro: corpo do LCD, placa verde, módulo I²C com o trimpot e a barra de 4 pinos do cabo
  p.bloco(dobradica, [0.0245, 0.0062, 0.0712], preto, [xLcd, -0.0031, 0]);
  p.bloco(dobradica, [0.034, 0.0016, 0.08], verdePcb, [xLcd, -0.007, 0]);
  p.bloco(dobradica, [0.019, 0.0016, 0.042], preto, [xLcd + 0.0062, -0.0118, 0.012]);
  p.bloco(dobradica, [0.0026, 0.0032, 0.04], preto, [xLcd + 0.0158, -0.0094, 0.012]);
  p.bloco(dobradica, [0.0066, 0.0045, 0.0066], azul, [xLcd + 0.0062, -0.0148, -0.0035]);
  p.bloco(dobradica, [0.0105, 0.0026, 0.0026], preto, [xLcd + 0.0062, -0.0139, 0.0315]);

  return {
    escrever(linhas) {
      const chave = linhas.join("\n");
      if (chave === tela.ultimo) return;
      tela.ultimo = chave;
      const { ctx, w, h } = tela;
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      desenharLcd(ctx, w, h, linhas);
      ctx.restore();
      tela.tex.update();
    },
  };
}

/**
 * Cabo de 4 vias (roxo, branco, cinza, preto) do conector DISPLAY da placa até a barra de pinos do módulo
 * I²C na tampa. É refeito quando a tampa gira, para continuar preso nas duas pontas.
 */
function criarCaboLcd(scene, raiz, p) {
  const cores = ["#6a3fa0", "#e9e9e9", "#8a8f96", "#141619"];
  const PASSO = 0.00254;
  const inicio = [0, 1, 2, 3].map((i) => new Vector3(DISPLAY.x - (i - 1.5) * PASSO, Y_PLACA + 0.0087, DISPLAY.z));
  // pinos da barra no módulo I²C (coordenadas da dobradiça, com a tampa fechada)
  const pinosBarra = [0, 1, 2, 3].map((i) => new Vector3(-0.026 + 0.0062 + (i - 1.5) * PASSO, -0.0152, 0.0315));
  const dobradica = new Vector3(W / 2, H, 0);
  const fios = cores.map((hex, i) => {
    const fio = MeshBuilder.CreateTube(
      "caixaMonitoramento_fioLcd",
      { path: caminho(i, 0), radius: 0.00065, tessellation: 8, updatable: true },
      scene,
    );
    fio.material = p.material(hex, { rugosidade: 0.5 });
    fio.parent = raiz;
    return fio;
  });

  function caminho(i, angulo) {
    const giro = Matrix.RotationZ(angulo);
    const fim = Vector3.TransformCoordinates(pinosBarra[i], giro).addInPlace(dobradica);
    const baixo = Vector3.TransformNormal(new Vector3(0, -1, 0), giro); // sai do pino para longe da tampa
    const a = inicio[i];
    return Curve3.CreateCubicBezier(a, a.add(new Vector3(0.004, 0.014, 0.004)), fim.add(baixo.scale(0.018)), fim, 18).getPoints();
  }

  return {
    atualizar(angulo) {
      fios.forEach((fio, i) => MeshBuilder.CreateTube(fio.name, { path: caminho(i, angulo), instance: fio }));
    },
  };
}

/**
 * Etiqueta "Sensor de vibração" com o valor e o estado da medição, ligada por uma linha a um LED sobre o
 * MPU-6050. Fica no grupo de desenho 3, por cima da caixa aberta (grupo 2), e sempre de frente para a câmera.
 */
function criarChamadaVibracao(scene, raiz) {
  const no = new TransformNode("caixaMonitoramento_chamada", scene);
  no.parent = raiz;
  no.setEnabled(false);
  const g = GRANDEZA_POR_ID.vibracao;
  const largura = 0.085;
  const ponta = new Vector3(MPU.x, MPU.y + 0.002, MPU.z);

  // o billboard não gira a própria posição com o pai: ela vem de uma âncora (abaixo da caixa na tela, onde
  // o X da caixa aponta para cima) e a etiqueta fica na origem dela
  const ancora = new TransformNode("caixaMonitoramento_ancoraEtiqueta", scene);
  ancora.parent = no;
  ancora.position.set(-W / 2 - 0.024, H, -0.03);
  const etiqueta = MeshBuilder.CreatePlane("caixaMonitoramento_etiquetaVibracao", { width: largura, height: (largura * 240) / 640 }, scene);
  etiqueta.billboardMode = Mesh.BILLBOARDMODE_ALL;
  const tex = new DynamicTexture("tex_caixaMonitoramento_etiquetaVibracao", { width: 640, height: 240 }, scene, true);
  tex.hasAlpha = true;
  const matEtiqueta = new StandardMaterial("mat_caixaMonitoramento_etiquetaVibracao", scene);
  matEtiqueta.diffuseTexture = tex;
  matEtiqueta.emissiveTexture = tex;
  matEtiqueta.useAlphaFromDiffuseTexture = true;
  matEtiqueta.disableLighting = true;
  matEtiqueta.backFaceCulling = false;
  etiqueta.material = matEtiqueta;

  const matLed = new StandardMaterial("mat_caixaMonitoramento_ledVibracao", scene);
  matLed.disableLighting = true;
  const led = MeshBuilder.CreateSphere("caixaMonitoramento_ledVibracao", { diameter: 0.004, segments: 8 }, scene);
  led.material = matLed;
  led.position.copyFrom(ponta);
  // do centro da etiqueta (ela cobre o pedaço de dentro) até o LED
  const linha = MeshBuilder.CreateLines("caixaMonitoramento_linhaVibracao", { points: [ancora.position.clone(), ponta] }, scene);
  linha.color = new Color3(1, 0.35, 0.35);
  for (const m of [linha, led, etiqueta]) {
    m.parent = m === etiqueta ? ancora : no;
    m.renderingGroupId = 3;
    m.isPickable = false;
  }

  let anterior = "";
  return {
    raiz: no,
    atualizar(estado, tv) {
      const chave = `${estado.id}|${tv.valor}|${tv.unidade}`;
      if (chave === anterior) return;
      anterior = chave;
      matLed.emissiveColor = Color3.FromHexString(estado.cor);
      desenharEtiqueta(tex.getContext(), g, estado, tv);
      tex.update();
    },
  };
}

/** Junta as peças de mesmo material do mesmo nó (menos chamadas de desenho, importante no headset). */
function mesclarPorMaterial(no) {
  const grupos = new Map();
  for (const m of no.getChildMeshes(true)) {
    if (m.unicoNaMescla) continue;
    if (!grupos.has(m.material)) grupos.set(m.material, []);
    grupos.get(m.material).push(m);
  }
  for (const lista of grupos.values()) {
    if (lista.length < 2) continue;
    const mesclada = Mesh.MergeMeshes(lista, true, true);
    if (!mesclada) continue;
    mesclada.name = `caixaMonitoramento__${lista[0].material.name}`;
    mesclada.setParent(no);
  }
}

// ---------- desenhos (topo do canvas = +X, direita = +Z)

function ruido(ctx, w, h, n, cores) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = cores[i % cores.length];
    ctx.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6);
  }
}

/** LCD 16×2 com luz de fundo azul e caracteres em matriz de pontos 5×8. */
function desenharLcd(ctx, w, h, linhas) {
  ctx.fillStyle = "#1d3fe0";
  ctx.fillRect(0, 0, w, h);
  const margemX = w * 0.035;
  const margemY = h * 0.12;
  const cw = (w - 2 * margemX) / 16;
  const ch = (h - 2 * margemY) / 2;
  const dx = cw / 6; // 5 pontos + espaço
  const dy = (ch * 0.92) / 8;
  ctx.font = `700 ${ch * 0.92}px Consolas, "Courier New", monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let l = 0; l < 2; l++) {
    const texto = (linhas[l] ?? "").padEnd(16).slice(0, 16);
    for (let c = 0; c < 16; c++) {
      const x0 = margemX + c * cw;
      const y0 = margemY + l * ch;
      ctx.fillStyle = "rgba(120,150,255,0.18)"; // pontos apagados
      ctx.fillRect(x0 + dx * 0.15, y0, dx * 5, dy * 8);
      ctx.fillStyle = "#eef3ff";
      ctx.fillText(texto[c], x0 + dx * 2.65, y0 + dy * 4.2);
    }
  }
  // separa os pontos da matriz
  ctx.fillStyle = "#1d3fe0";
  for (let c = 0; c < 16; c++) {
    for (let i = 0; i <= 5; i++) ctx.fillRect(margemX + c * cw + dx * 0.15 + i * dx - 0.6, 0, 1.2, h);
  }
  for (let l = 0; l < 2; l++) {
    for (let j = 0; j <= 8; j++) ctx.fillRect(0, margemY + l * ch + j * dy - 0.6, w, 1.2);
  }
}

function pinos(ctx, x0, y, n, passo, raio = 2.6) {
  for (let i = 0; i < n; i++) {
    ctx.beginPath();
    ctx.arc(x0 + i * passo, y, raio, 0, 2 * Math.PI);
    ctx.fillStyle = "#d9b75a";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x0 + i * passo, y, raio * 0.45, 0, 2 * Math.PI);
    ctx.fillStyle = "#3a3a3a";
    ctx.fill();
  }
}

/** Placa branca do módulo IoT com o letreiro (como na foto). */
function desenharPlaca(ctx, w, h) {
  const mm = w / (PLACA.largura * 1000);
  // posição no desenho a partir das coordenadas da caixa
  const dx = (z) => (z - (PLACA.z - PLACA.largura / 2)) * 1000 * mm;
  const dy = (x) => (PLACA.x + PLACA.altura / 2 - x) * 1000 * mm;
  ctx.fillStyle = "#efede7";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "rgba(150,150,140,0.35)"; // trilhas por baixo da máscara
  ctx.lineWidth = 0.5 * mm;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(dx(0.004), dy(-0.012 - i * 0.003));
    ctx.lineTo(dx(-0.002), dy(-0.012 - i * 0.003));
    ctx.lineTo(dx(-0.002), dy(-0.034));
    ctx.stroke();
  }
  ctx.fillStyle = "#3a3d42";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${1.9 * mm}px Arial, sans-serif`;
  ctx.fillText("SENAI", dx(0.002), 2.4 * mm);
  ctx.fillText("MÓDULO IOT", dx(0.022), 2.4 * mm);
  ctx.font = `700 ${1.3 * mm}px Arial, sans-serif`;
  ctx.fillText("MAX6675_ENCODER", dx(0.012), dy(-0.0372));
  ctx.fillText("SCT013", dx(0.0265), dy(-0.0218));
  const vertical = (texto, x, y) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(texto, 0, 0);
    ctx.restore();
  };
  vertical("MPU6050", dx(-0.0026), dy(-0.0175));
  vertical("DISPLAY", dx(0.0026), dy(-0.0235));
}

function desenharEsp32(ctx, w, h) {
  ctx.fillStyle = "#16181b";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 8; i++) for (const x of [w * 0.08, w * 0.92]) pinos(ctx, x, h * (0.2 + i * 0.1), 1, 0, w * 0.035);
  ctx.fillStyle = "#2b2e33";
  ctx.fillRect(w * 0.3, h * 0.48, w * 0.4, h * 0.3);
  ctx.fillStyle = "#9aa1aa";
  ctx.font = `600 ${h * 0.06}px Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("ESP32-C3", w * 0.5, h * 0.63);
  ctx.fillStyle = "#3b3f46"; // antena cerâmica
  ctx.fillRect(w * 0.3, h * 0.86, w * 0.4, h * 0.1);
  ctx.fillStyle = "#e23b2e"; // LED
  ctx.fillRect(w * 0.22, h * 0.26, w * 0.07, h * 0.04);
}

function desenharMpu6050(ctx, w, h) {
  ctx.fillStyle = "#1f56b8";
  ctx.fillRect(0, 0, w, h);
  // pinos na borda de baixo, com os nomes em cima
  pinos(ctx, w * 0.08, h * 0.88, 8, w * 0.12, w * 0.022);
  ctx.fillStyle = "#eef3ff";
  ctx.font = `600 ${h * 0.075}px Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ["VCC", "GND", "SCL", "SDA", "XDA", "XCL", "AD0", "INT"].forEach((t, i) => ctx.fillText(t, w * 0.08 + i * w * 0.12, h * 0.73));
  ctx.fillStyle = "#121417";
  ctx.fillRect(w * 0.42, h * 0.3, w * 0.17, h * 0.24);
  ctx.fillStyle = "#e0a32a"; // capacitor amarelo
  ctx.fillRect(w * 0.18, h * 0.34, w * 0.08, h * 0.12);
  ctx.fillStyle = "#eef3ff";
  ctx.font = `700 ${h * 0.11}px Arial, sans-serif`;
  ctx.fillText("GY-521", w * 0.5, h * 0.14);
  // furos de fixação nos cantos de cima
  ctx.strokeStyle = "#eef3ff";
  ctx.lineWidth = w * 0.008;
  for (const x of [w * 0.095, w * 0.905]) {
    ctx.beginPath();
    ctx.arc(x, h * 0.16, h * 0.07, 0, 2 * Math.PI);
    ctx.stroke();
  }
}
