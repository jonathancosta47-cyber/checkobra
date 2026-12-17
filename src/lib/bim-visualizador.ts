// Motor do visualizador IFC (só no navegador; carregado sob demanda pela tela /bim). Usa
// @thatopen/components (mundo, câmera, renderer, Fragments, Clipper, BoundingBoxer) e o worker do
// @thatopen/fragments servido pelo próprio site. Abre sempre o .frag (o IFC original só converte).
// dispose() libera modelos, cena, renderer e worker ao sair da tela.
import * as THREE from "three";
import * as OBC from "@thatopen/components";
import * as FRAGS from "@thatopen/fragments";
import workerUrl from "@thatopen/fragments/worker?url";
import { pavimentosDaArvore, type NoEspacial, type Pavimento, type DadosItem } from "./bim";
import { MARCA, STATUS } from "./cores";

export type Vista = "topo" | "frente" | "lateral" | "perspectiva";
export type Ferramenta = "selecionar" | "medir";

export interface InfoModelo {
  id: string;
  arvore: NoEspacial;
  pavimentos: Pavimento[];
  porCategoria: Record<string, number[]>;
  categoriaDe: Map<number, string>;
}
export interface Selecao {
  modeloId: string;
  localId: number;
}

type Mundo = OBC.SimpleWorld<OBC.SimpleScene, OBC.OrthoPerspectiveCamera, OBC.SimpleRenderer>;

const COR_SELECAO: FRAGS.MaterialDefinition = {
  color: new THREE.Color(MARCA.dourado),
  renderedFaces: FRAGS.RenderedFaces.TWO,
  opacity: 1,
  transparent: false,
};

export class Visualizador {
  private components = new OBC.Components();
  private mundo: Mundo;
  private fragments: OBC.FragmentsManager;
  private selecao: Selecao | null = null;
  private ferramenta: Ferramenta = "selecionar";
  private pontosMedida: THREE.Vector3[] = [];
  private objetosMedida: THREE.Object3D[] = [];
  private corte: { id: string; eixo: "y" | "x" } | null = null;
  private inicioToque: { x: number; y: number } | null = null;
  private destruido = false;

  private get renderer() {
    return this.mundo.renderer as OBC.SimpleRenderer;
  }

  onSelecionar: (s: Selecao | null) => void = () => {};
  onMedida: (metros: number | null, pontos: number) => void = () => {};

  constructor(private container: HTMLElement) {
    const worlds = this.components.get(OBC.Worlds);
    this.mundo = worlds.create<OBC.SimpleScene, OBC.OrthoPerspectiveCamera, OBC.SimpleRenderer>();
    this.mundo.scene = new OBC.SimpleScene(this.components);
    this.mundo.scene.setup();
    this.mundo.scene.three.background = new THREE.Color(MARCA.fundo);
    this.mundo.renderer = new OBC.SimpleRenderer(this.components, container);
    this.mundo.camera = new OBC.OrthoPerspectiveCamera(this.components);
    this.components.init();
    this.components.get(OBC.Grids).create(this.mundo);

    this.fragments = this.components.get(OBC.FragmentsManager);
    this.fragments.init(workerUrl);
    this.mundo.camera.controls.addEventListener(
      "rest",
      () => void this.fragments.core.update(true),
    );
    this.mundo.onCameraChanged.add((camera) => {
      for (const [, model] of this.fragments.list) model.useCamera(camera.three);
      void this.fragments.core.update(true);
    });
    this.fragments.list.onItemSet.add(({ value: model }) => {
      model.useCamera(this.mundo.camera.three);
      this.mundo.scene.three.add(model.object);
      void this.fragments.core.update(true);
    });

    const clipper = this.components.get(OBC.Clipper);
    clipper.enabled = true;

    const canvas = this.renderer.three.domElement;
    canvas.style.touchAction = "none";
    canvas.addEventListener("pointerdown", this.aoApertar);
    canvas.addEventListener("pointerup", this.aoSoltar);
  }

  // ───────────── modelos ─────────────

  async carregar(id: string, bytes: Uint8Array): Promise<InfoModelo> {
    const model = await this.fragments.core.load(bytes, {
      modelId: id,
      camera: this.mundo.camera.three,
    });
    await this.fragments.core.update(true);
    const arvore = (await model.getSpatialStructure()) as NoEspacial;
    const cats = await model.getCategories();
    const porCategoria = (await model.getItemsOfCategories(
      cats.map((c) => new RegExp(`^${c}$`)),
    )) as Record<string, number[]>;
    const idsPav = porCategoria["IFCBUILDINGSTOREY"] ?? [];
    // na árvore e nas categorias, só o que tem geometria (tira psets, quantidades, tipos…)
    const comGeometria = new Set(await model.getItemsIdsWithGeometry());
    const categoriaDe = new Map<number, string>();
    for (const [cat, ids] of Object.entries(porCategoria)) {
      const visiveis = ids.filter((i) => comGeometria.has(i));
      if (!visiveis.length) delete porCategoria[cat];
      else porCategoria[cat] = visiveis;
      for (const i of visiveis) categoriaDe.set(i, cat);
    }
    const dados = idsPav.length
      ? ((await model.getItemsData(idsPav, {
          attributesDefault: false,
          attributes: ["Name", "Elevation"],
          relationsDefault: { attributes: false, relations: false },
        })) as DadosItem[])
      : [];
    const nomes = new Map<number, { nome: string; elevacao: number | null }>();
    idsPav.forEach((pid, k) => {
      const d = dados[k] ?? {};
      const nome = d["Name"] && !Array.isArray(d["Name"]) ? String(d["Name"].value ?? "") : "";
      const el =
        d["Elevation"] && !Array.isArray(d["Elevation"]) ? Number(d["Elevation"].value) : NaN;
      nomes.set(pid, { nome, elevacao: Number.isFinite(el) ? el : null });
    });
    return { id, arvore, pavimentos: pavimentosDaArvore(arvore, nomes), porCategoria, categoriaDe };
  }

  async descarregar(id: string) {
    if (this.selecao?.modeloId === id) this.selecionar(null);
    await this.fragments.core.disposeModel(id);
  }

  modeloVisivel(id: string, visivel: boolean) {
    const m = this.fragments.list.get(id);
    if (m) m.object.visible = visivel;
    void this.fragments.core.update(true);
  }

  // ───────────── câmera ─────────────

  private caixa(): THREE.Box3 {
    const b = new THREE.Box3();
    for (const [, m] of this.fragments.list) if (m.object.visible) b.expandByObject(m.object);
    if (b.isEmpty()) b.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(10, 10, 10));
    return b;
  }

  // fitToSphere mantém o ângulo da câmera (o fitToBox arredonda para múltiplos de 90°)
  async enquadrar() {
    await this.mundo.camera.controls.fitToSphere(
      this.caixa().getBoundingSphere(new THREE.Sphere()),
      true,
    );
  }

  async vista(v: Vista) {
    const b = this.caixa();
    const c = b.getCenter(new THREE.Vector3());
    const t = b.getSize(new THREE.Vector3()).length() || 10;
    const ctl = this.mundo.camera.controls;
    if (v === "topo") await ctl.setLookAt(c.x, c.y + t, c.z + 0.001, c.x, c.y, c.z, false);
    else if (v === "frente") await ctl.setLookAt(c.x, c.y, c.z + t, c.x, c.y, c.z, false);
    else if (v === "lateral") await ctl.setLookAt(c.x + t, c.y, c.z, c.x, c.y, c.z, false);
    else await ctl.setLookAt(c.x + t * 0.7, c.y + t * 0.5, c.z + t * 0.7, c.x, c.y, c.z, false);
    await this.enquadrar();
  }

  // ───────────── seleção e visibilidade ─────────────

  private aoApertar = (e: PointerEvent) => {
    this.inicioToque = { x: e.clientX, y: e.clientY };
  };
  private aoSoltar = (e: PointerEvent) => {
    const i = this.inicioToque;
    this.inicioToque = null;
    if (!i || Math.hypot(e.clientX - i.x, e.clientY - i.y) > 6) return; // foi arrasto (orbitar)
    void this.tocar(e.clientX, e.clientY);
  };

  private async tocar(x: number, y: number) {
    const r = await this.fragments.raycast({
      camera: this.mundo.camera.three,
      mouse: new THREE.Vector2(x, y),
      dom: this.renderer.three.domElement,
    });
    if (this.ferramenta === "medir") return this.pontoDeMedida(r?.point ?? null);
    this.selecionar(r ? { modeloId: r.fragments.modelId, localId: r.localId } : null);
  }

  async selecionar(s: Selecao | null) {
    if (this.selecao)
      await this.fragments.list.get(this.selecao.modeloId)?.resetHighlight([this.selecao.localId]);
    this.selecao = s;
    if (s) await this.fragments.list.get(s.modeloId)?.highlight([s.localId], COR_SELECAO);
    await this.fragments.core.update(true);
    this.onSelecionar(s);
  }

  async dadosDoItem(s: Selecao): Promise<DadosItem | null> {
    const m = this.fragments.list.get(s.modeloId);
    if (!m) return null;
    const [d] = (await m.getItemsData([s.localId], {
      attributesDefault: true,
      relations: {
        IsDefinedBy: { attributes: true, relations: true },
        HasAssociations: { attributes: true, relations: true },
        ContainedInStructure: { attributes: true, relations: false },
      },
      relationsDefault: { attributes: false, relations: false },
    })) as DadosItem[];
    return d ?? null;
  }

  async ocultarSelecionado() {
    const s = this.selecao;
    if (!s) return;
    await this.selecionar(null);
    await this.fragments.list.get(s.modeloId)?.setVisible([s.localId], false);
    await this.fragments.core.update(true);
  }

  async mostrarTudo() {
    for (const [, m] of this.fragments.list) await m.resetVisible();
    await this.fragments.core.update(true);
  }

  async definirVisivel(modeloId: string, ids: number[], visivel: boolean) {
    await this.fragments.list.get(modeloId)?.setVisible(ids, visivel);
    await this.fragments.core.update(true);
  }

  async isolar(modeloId: string, ids: number[]) {
    for (const [id, m] of this.fragments.list) {
      await m.setVisible(undefined, false);
      if (id === modeloId) await m.setVisible(ids, true);
    }
    await this.fragments.core.update(true);
  }

  async idsPorGuids(modeloId: string, guids: string[]): Promise<number[]> {
    const m = this.fragments.list.get(modeloId);
    if (!m || !guids.length) return [];
    return (await m.getLocalIdsByGuids(guids)).filter((x): x is number => x !== null);
  }

  // Enquadra só estes elementos (mantendo o ângulo da câmera).
  async enquadrarItens(modeloId: string, ids: number[]) {
    const m = this.fragments.list.get(modeloId);
    if (!m || !ids.length) return this.enquadrar();
    const caixa = await m.getMergedBox(ids);
    if (caixa.isEmpty()) return this.enquadrar();
    await this.mundo.camera.controls.fitToSphere(caixa.getBoundingSphere(new THREE.Sphere()), true);
  }

  // ───────────── cores (Colorir por) ─────────────

  // Nome + tipo (para o mapa categoria → atividade) e GlobalId dos elementos, em lotes.
  async nomesEGuids(modeloId: string, ids: number[]) {
    const m = this.fragments.list.get(modeloId);
    if (!m || !ids.length) return { nomes: [] as string[], guids: [] as string[] };
    const nomes: string[] = [];
    for (let i = 0; i < ids.length; i += 2000) {
      const lote = (await m.getItemsData(ids.slice(i, i + 2000), {
        attributesDefault: false,
        attributes: ["Name", "ObjectType"],
        relationsDefault: { attributes: false, relations: false },
      })) as DadosItem[];
      for (const d of lote) {
        const v = (k: string) => {
          const a = d[k];
          return a && !Array.isArray(a) ? String(a.value ?? "") : "";
        };
        nomes.push(`${v("Name")} ${v("ObjectType")}`.trim());
      }
    }
    const guids = (await m.getGuidsByLocalIds(ids)).map((g) => g ?? "");
    return { nomes, guids };
  }

  async colorir(modeloId: string, grupos: Map<string, number[]>, fantasma: number[] = []) {
    const m = this.fragments.list.get(modeloId);
    if (!m) return;
    await m.resetColor(undefined);
    await m.resetOpacity(undefined);
    for (const [cor, ids] of grupos) if (ids.length) await m.setColor(ids, new THREE.Color(cor));
    if (fantasma.length) await m.setOpacity(fantasma, 0.12);
    await this.fragments.core.update(true);
  }

  async limparCores() {
    for (const [, m] of this.fragments.list) {
      await m.resetColor(undefined);
      await m.resetOpacity(undefined);
    }
    await this.fragments.core.update(true);
  }

  // ───────────── ferramentas ─────────────

  usarFerramenta(f: Ferramenta) {
    this.ferramenta = f;
    this.limparMedida();
  }

  private pontoDeMedida(p: THREE.Vector3 | null) {
    if (!p) return;
    if (this.pontosMedida.length >= 2) this.limparMedida();
    this.pontosMedida.push(p.clone());
    const raio = Math.max(0.03, this.caixa().getSize(new THREE.Vector3()).length() / 400);
    const bola = new THREE.Mesh(
      new THREE.SphereGeometry(raio, 12, 12),
      new THREE.MeshBasicMaterial({ color: STATUS.erro, depthTest: false }),
    );
    bola.position.copy(p);
    bola.renderOrder = 10;
    this.adicionarMedida(bola);
    if (this.pontosMedida.length === 2) {
      const [a, b] = this.pontosMedida as [THREE.Vector3, THREE.Vector3];
      const linha = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([a, b]),
        new THREE.LineBasicMaterial({ color: STATUS.erro, depthTest: false }),
      );
      linha.renderOrder = 10;
      this.adicionarMedida(linha);
      this.onMedida(a.distanceTo(b), 2);
    } else this.onMedida(null, 1);
  }
  private adicionarMedida(o: THREE.Object3D) {
    this.objetosMedida.push(o);
    this.mundo.scene.three.add(o);
  }
  limparMedida() {
    for (const o of this.objetosMedida) {
      this.mundo.scene.three.remove(o);
      if (o instanceof THREE.Mesh || o instanceof THREE.Line) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    }
    this.objetosMedida = [];
    this.pontosMedida = [];
    this.onMedida(null, 0);
  }

  // Corte: plano horizontal (altura) ou vertical (eixo X), na posição 0..1 da caixa do modelo.
  async cortar(eixo: "y" | "x" | null, posicao = 0.5) {
    const clipper = this.components.get(OBC.Clipper);
    if (!eixo) {
      if (this.corte) await clipper.delete(this.mundo, this.corte.id);
      this.corte = null;
      return;
    }
    const b = this.caixa();
    const p = new THREE.Vector3().lerpVectors(b.min, b.max, 0.5);
    if (eixo === "y") p.y = b.min.y + (b.max.y - b.min.y) * posicao;
    else p.x = b.min.x + (b.max.x - b.min.x) * posicao;
    const normal = eixo === "y" ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(-1, 0, 0);
    if (this.corte && this.corte.eixo !== eixo) {
      await clipper.delete(this.mundo, this.corte.id);
      this.corte = null;
    }
    if (!this.corte) {
      const id = clipper.createFromNormalAndCoplanarPoint(this.mundo, normal, p);
      const plano = clipper.list.get(id);
      if (plano) plano.visible = false;
      this.corte = { id, eixo };
    } else clipper.list.get(this.corte.id)?.setFromNormalAndCoplanarPoint(normal, p);
    await this.fragments.core.update(true);
  }

  async capturarPng(): Promise<Blob | null> {
    this.renderer.three.render(this.mundo.scene.three, this.mundo.camera.three);
    return new Promise((ok) => this.renderer.three.domElement.toBlob((b) => ok(b), "image/png"));
  }

  redimensionar() {
    this.renderer.resize(undefined);
    this.mundo.camera.updateAspect();
  }

  dispose() {
    if (this.destruido) return;
    this.destruido = true;
    const canvas = this.mundo.renderer?.three.domElement;
    canvas?.removeEventListener("pointerdown", this.aoApertar);
    canvas?.removeEventListener("pointerup", this.aoSoltar);
    this.limparMedida();
    this.components.dispose();
    this.container.replaceChildren();
  }
}
