import type { Lot } from '../city/layout';
import { MarketError, type MarketApi } from '../market/api';
import { PLANS } from '../market/plans';
import type { UploadKind } from '../market/types';
import { extOf, IMAGE_EXTS, inspectImageFile, inspectModelFile, MODEL_EXTS, type UserAssets } from '../market/userAssets';

const KIND_LABEL: Record<UploadKind, string> = { model: 'Modelo 3D', texture: 'Textura de parede/piso', logo: 'Logo' };
const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`;

/** Janela (fora do VR) onde o dono envia modelos 3D, texturas e logos para o terreno. */
export function openUploadsModal(lot: Lot, api: MarketApi, user: UserAssets, onChange: () => void): Promise<void> {
  document.exitPointerLock?.();
  const el = document.getElementById('modal')!;
  el.classList.remove('hidden');
  return new Promise((resolve) => {
    const render = (msg = '', err = false) => {
      const st = api.lots().get(lot.id)!;
      const plan = PLANS[st.plan];
      el.innerHTML = '';
      const card = document.createElement('div');
      card.className = 'card form';
      card.innerHTML = `
        <h2>Meus arquivos — ${st.storeName}</h2>
        <p class="small">Plano <b>${plan.name}</b>: até ${plan.maxModels} modelos 3D (${mb(plan.maxModelBytes)} e ${plan.maxModelTriangles.toLocaleString('pt-BR')} triângulos cada)
        e ${plan.maxImages} imagens (${mb(plan.maxImageBytes)} cada).${st.plan === 'basico' ? ' Lâmpadas, LED e neon são do plano Premium.' : ''}</p>
        <p class="small">Modelos: GLB (recomendado), GLTF com tudo embutido, FBX, OBJ ou 3DS. Medidas em metros; arquivos em cm/mm são convertidos.</p>`;
      const row = document.createElement('div');
      row.className = 'row';
      const pick = (kind: UploadKind, accept: string) => {
        const b = document.createElement('button');
        b.textContent = `Enviar ${KIND_LABEL[kind].toLowerCase()}`;
        b.onclick = () => {
          const inp = document.createElement('input');
          inp.type = 'file'; inp.accept = accept; inp.multiple = true;
          inp.onchange = async () => {
            for (const f of Array.from(inp.files ?? [])) {
              render(`Lendo ${f.name}…`);
              try { await upload(kind, f); render(`${f.name} enviado.`); }
              catch (e) { render(`${f.name}: ${e instanceof Error ? e.message : 'erro ao ler o arquivo'}`, true); return; }
            }
          };
          inp.click();
        };
        row.appendChild(b);
      };
      pick('model', MODEL_EXTS.map((e) => `.${e}`).join(','));
      pick('texture', IMAGE_EXTS.map((e) => `.${e}`).join(','));
      pick('logo', IMAGE_EXTS.map((e) => `.${e}`).join(','));
      card.appendChild(row);
      if (msg) { const p = document.createElement('p'); p.className = err ? 'error' : 'small'; p.textContent = msg; card.appendChild(p); }
      const list = document.createElement('div');
      list.className = 'uploads';
      if (!st.uploads.length) list.innerHTML = '<p class="small">Nenhum arquivo enviado ainda.</p>';
      for (const u of st.uploads) {
        const line = document.createElement('div');
        line.className = 'upload-line';
        const info = u.kind === 'model' ? `${u.triangles?.toLocaleString('pt-BR')} triângulos · ${u.size?.map((v) => v.toFixed(2)).join(' x ')} m` : `${(u.aspect ?? 1).toFixed(2)}:1`;
        line.innerHTML = `<span><b>${u.name}</b><br><small>${KIND_LABEL[u.kind]} · ${mb(u.bytes)} · ${info}</small></span>`;
        const del = document.createElement('button');
        del.className = 'ghost'; del.textContent = 'Apagar';
        del.onclick = async () => {
          if (!confirm(`Apagar ${u.name}? Tudo que usa este arquivo no terreno também sai.`)) return;
          api.removeUpload(lot.id, u.id); await user.store.delete(u.id); user.forget(u.id); onChange(); render('Arquivo apagado.');
        };
        line.appendChild(del);
        list.appendChild(line);
      }
      card.appendChild(list);
      const close = document.createElement('button');
      close.textContent = 'Fechar'; close.className = 'ghost';
      close.onclick = () => { el.classList.add('hidden'); el.innerHTML = ''; resolve(); };
      const r2 = document.createElement('div'); r2.className = 'row'; r2.appendChild(close);
      card.appendChild(r2);
      el.appendChild(card);
    };

    const upload = async (kind: UploadKind, f: File) => {
      const ext = extOf(f.name);
      const meta = { kind, name: f.name, ext, bytes: f.size } as Parameters<MarketApi['addUpload']>[1];
      if (kind === 'model') {
        if (!MODEL_EXTS.includes(ext)) throw new MarketError('Formato não aceito. Use GLB, GLTF, FBX, OBJ ou 3DS.');
        const plan = PLANS[api.lots().get(lot.id)!.plan];
        if (f.size > plan.maxModelBytes) throw new MarketError(`Arquivo grande demais (máximo ${mb(plan.maxModelBytes)}).`);
        const info = await inspectModelFile(f, ext);
        meta.triangles = info.triangles;
        meta.size = info.size.map((v) => Math.round(v * 1000) / 1000) as [number, number, number];
        if (info.unitNote) setTimeout(() => render(`${f.name}: ${info.unitNote}.`), 0);
      } else {
        if (!IMAGE_EXTS.includes(ext)) throw new MarketError('Formato não aceito. Use PNG, JPG ou WEBP.');
        meta.aspect = (await inspectImageFile(f)).aspect;
      }
      const up = api.addUpload(lot.id, meta); // valida os limites do plano
      try { await user.store.put(up.id, f); }
      catch (e) { api.removeUpload(lot.id, up.id); throw e; }
      onChange();
    };

    render();
  });
}
