import React, { ChangeEvent, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowRight, BarChart3, Boxes, Camera, Check, CheckCircle2, ChevronDown,
  CircleHelp, CopyPlus, Download, FileSpreadsheet, FileText, Globe2, LayoutGrid, ListFilter, Menu, PackageCheck,
  Pencil, Plus, ScanLine, Search, Settings, Sparkles, Trash2, UploadCloud, X
} from 'lucide-react';
import { recognize } from 'tesseract.js';
import './styles.css';
import { raceWithTimeout, validateImageFile } from './lib/browserSafety';
import { buildDemoProducts, createManualProduct, DemoScenario, exportRowsToCsv, extractInventoryRows, normalizeOcrText, ProductRow } from './lib/extractor';
import { buildInventoryXlsx, buildSageRetailCsv, buildWeasyCatalogXlsx } from './lib/exporters';
import { confirmInventoryBatch, loadInventory, saveInventory } from './lib/inventory';
import { analyzeImageWithVision, blobToBase64, resolveVisionEndpoint, VisionEndpoint } from './lib/vision';
import { DEFAULT_REMOTE_AI_URL } from './lib/config';

const REMOTE_AI_URL_STORAGE_KEY = 'stocksnap-rosita.remote-ai-url.v1';

const scenarioLabels: Record<DemoScenario, string> = {
  'prateleira-retalho': 'Produtos em prateleira',
  bolsas: 'Malas e acessórios',
  'blusas-verao': 'Roupa e coleção de verão',
  'caixa-beppi': 'Calçado e caixas',
  'texto-livre': 'Lista ou texto livre'
};

const currency = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });

function App() {
  const [scenario, setScenario] = useState<DemoScenario>('prateleira-retalho');
  const [inventory, setInventory] = useState(() => loadInventory(window.localStorage));
  const [previewUrl, setPreviewUrl] = useState('');
  const [freeText, setFreeText] = useState('');
  const [rows, setRows] = useState<ProductRow[]>(() => {
    if (inventory.draftRows.length) return inventory.draftRows;
    if (inventory.catalog.length || inventory.movements.length) return [];
    return [];
  });
  const [confirmed, setConfirmed] = useState(false);
  const [ocrStatus, setOcrStatus] = useState('Motor OCR disponível');
  const [isReading, setIsReading] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [sageOpen, setSageOpen] = useState(false);
  const [sagePriceLine, setSagePriceLine] = useState(1);
  const [sageDecimal, setSageDecimal] = useState<',' | '.'>(',');
  const [sageFamily, setSageFamily] = useState('');
  const [sageError, setSageError] = useState('');
  const [siteOpen, setSiteOpen] = useState(false);
  const [siteCategory, setSiteCategory] = useState('');
  const [siteStatus, setSiteStatus] = useState<'Rascunho' | 'Publicado'>('Rascunho');
  const [siteImageExtension, setSiteImageExtension] = useState<'webp' | 'jpg' | 'png'>('webp');
  const [siteError, setSiteError] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [weasyTemplateName, setWeasyTemplateName] = useState('');
  const [showDemoMapping, setShowDemoMapping] = useState(false);
  const [storageWarning, setStorageWarning] = useState('');
  const [remoteAiUrl, setRemoteAiUrl] = useState(() => {
    try {
      return window.localStorage.getItem(REMOTE_AI_URL_STORAGE_KEY) || DEFAULT_REMOTE_AI_URL;
    } catch {
      return DEFAULT_REMOTE_AI_URL;
    }
  });
  const [visionEndpoint, setVisionEndpoint] = useState<VisionEndpoint | null>(null);

  useEffect(() => {
    let active = true;
    try {
      window.localStorage.setItem(REMOTE_AI_URL_STORAGE_KEY, remoteAiUrl);
    } catch {
      // storage indisponível — a app continua, apenas sem memorizar o URL
    }
    const timer = window.setTimeout(() => {
      resolveVisionEndpoint(remoteAiUrl).then((endpoint) => {
        if (!active) return;
        setVisionEndpoint(endpoint);
        if (endpoint) setOcrStatus(endpoint.remote ? 'IA na nuvem pronta — analise uma fotografia' : 'IA de visão local pronta — analise uma fotografia');
      });
    }, 500);
    return () => { active = false; window.clearTimeout(timer); };
  }, [remoteAiUrl]);

  const totals = useMemo(() => ({
    items: rows.reduce((sum, row) => sum + row.quantidade, 0),
    value: rows.reduce((sum, row) => sum + row.quantidade * row.precoUnitario, 0),
    avgConfidence: rows.length ? rows.reduce((sum, row) => sum + row.confianca, 0) / rows.length : 0
  }), [rows]);

  useEffect(() => {
    setInventory((current) => {
      return { ...current, draftRows: rows };
    });
  }, [rows]);

  useEffect(() => {
    const saved = saveInventory(window.localStorage, inventory);
    setStorageWarning(saved ? '' : 'Não foi possível guardar neste browser. Exporte o lote antes de fechar a página.');
  }, [inventory]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const confirmLot = () => {
    if (!rows.length) return;
    const now = new Date();
    setInventory((current) => {
      const result = confirmInventoryBatch(current.catalog, rows, `entry-${now.getTime()}`, now.toISOString());
      const next = {
        ...current,
        draftRows: [],
        catalog: result.catalog,
        movements: [result.movement, ...current.movements]
      };
      return next;
    });
    setConfirmed(true);
    setOcrStatus('Lote confirmado e adicionado ao histórico');
  };

  const startNewLot = () => {
    setRows([]);
    setPreviewUrl('');
    setConfirmed(false);
    setOcrStatus('Novo lote pronto para captura');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const onImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const validationError = validateImageFile(file);
    if (validationError) {
      event.target.value = '';
      setPreviewUrl('');
      setConfirmed(false);
      setOcrStatus(validationError);
      return;
    }
    setPreviewUrl(URL.createObjectURL(file));
    setConfirmed(false);
    setOcrStatus('Imagem pronta para análise');
  };

  const parseText = (text = freeText) => {
    const extracted = extractInventoryRows(text);
    setRows(extracted.length ? extracted : buildDemoProducts(scenario));
    setConfirmed(false);
    setOcrStatus(extracted.length ? `${extracted.length} produto(s) pronto(s) para revisão` : 'Sem texto reconhecido — introduza uma lista ou adicione um produto');
  };

  const readPhoto = async () => {
    setConfirmed(false);
    if (!previewUrl) {
      parseText();
      return;
    }
    setIsReading(true);
    setOcrStatus('A preparar reconhecimento…');

    const endpoint = visionEndpoint ?? await resolveVisionEndpoint(remoteAiUrl);
    if (endpoint) {
      const sourceLabel = endpoint.remote ? 'IA na nuvem' : 'IA local';
      try {
        setOcrStatus(`A analisar a fotografia com ${sourceLabel}…`);
        const blob = await fetch(previewUrl).then((response) => response.blob());
        const base64 = await blobToBase64(blob);
        const extracted = await raceWithTimeout(
          analyzeImageWithVision(base64, endpoint.model, endpoint.baseUrl),
          180_000,
          'A análise demorou demasiado tempo.'
        );
        if (extracted.length) {
          setVisionEndpoint(endpoint);
          setRows(extracted);
          setOcrStatus(`${sourceLabel} · ${extracted.length} produto(s) reconhecido(s) — reveja antes de confirmar`);
          setIsReading(false);
          return;
        }
        setOcrStatus(`A ${sourceLabel} não devolveu produtos — a tentar OCR de texto…`);
      } catch (error) {
        console.error(error);
        setOcrStatus(`${sourceLabel} indisponível — a usar OCR de texto…`);
      }
    }

    try {
      const result = await raceWithTimeout(
        recognize(previewUrl, 'por+eng', {
          logger: (message) => {
            if (message.status) setOcrStatus(`${message.status} · ${Math.round((message.progress ?? 0) * 100)}%`);
          }
        }),
        60_000,
        'A análise demorou demasiado tempo.'
      );
      const text = normalizeOcrText(result.data.text);
      setFreeText(text || '');
      const extracted = extractInventoryRows(text);
      setRows(extracted.length ? extracted : buildDemoProducts(scenario));
      setOcrStatus(extracted.length ? `Análise concluída · ${extracted.length} produto(s) para revisão` : 'Não foi detetado texto útil — introduza a lista manualmente');
    } catch (error) {
      console.error(error);
      setOcrStatus(error instanceof Error && error.message.includes('demorou')
        ? 'A análise demorou demasiado — tente uma fotografia menor ou introduza o texto manualmente'
        : 'Não foi possível ler esta imagem — pode introduzir o texto manualmente');
      setRows(buildDemoProducts(scenario));
    } finally {
      setIsReading(false);
    }
  };

  const updateCell = (id: string, key: keyof ProductRow, value: string) => {
    setRows((current) => current.map((row) => row.id === id ? {
      ...row,
      [key]: key === 'quantidade' || key === 'precoUnitario' ? Number(value) : value
    } : row));
    setConfirmed(false);
  };

  const addManualProduct = () => {
    setRows((current) => [...current, createManualProduct(`manual-${Date.now()}`)]);
    setConfirmed(false);
    setOcrStatus('Nova linha manual adicionada — preencha os campos');
    window.setTimeout(() => document.getElementById('products')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };

  const addProductVariant = (source: ProductRow) => {
    setRows((current) => {
      const group = source.modelo.trim() || source.referencia.trim();
      const number = current.filter((row) => (row.modelo.trim() || row.referencia.trim()) === group).length + 1;
      return [...current, {
        ...source,
        id: `variant-${Date.now()}-${number}`,
        referencia: `${source.referencia}-V${number}`,
        tamanho: '',
        quantidade: 1,
        confianca: 1,
        observacoes: 'Variante duplicada; confirmar referência, tamanho, cor e stock.'
      }];
    });
    setConfirmed(false);
    setOcrStatus('Variante adicionada — preencha o novo tamanho e a cor');
  };

  const removeProduct = (id: string) => {
    setRows((current) => current.filter((row) => row.id !== id));
    setConfirmed(false);
    setOcrStatus('Linha removida do lote');
  };

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadCsv = () => {
    downloadBlob(new Blob([exportRowsToCsv(rows)], { type: 'text/csv;charset=utf-8' }), 'stocksnap-rosita.csv');
  };

  const downloadExcel = () => {
    const products = inventory.catalog.length ? inventory.catalog : rows;
    const file = buildInventoryXlsx(products, inventory.movements);
    downloadBlob(new Blob([file as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `stocksnap-inventario-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const downloadSage = () => {
    try {
      const products = inventory.catalog.length ? inventory.catalog : rows;
      const content = buildSageRetailCsv(products, { priceLine: sagePriceLine, decimalSeparator: sageDecimal, defaultFamily: sageFamily });
      downloadBlob(new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8' }), `sage-loja-artigos-${new Date().toISOString().slice(0, 10)}.csv`);
      setSageError('');
      setSageOpen(false);
    } catch (error) {
      setSageError(error instanceof Error ? error.message : 'Não foi possível gerar o ficheiro Sage.');
    }
  };

  const downloadWebsite = () => {
    try {
      const products = inventory.catalog.length ? inventory.catalog : rows;
      if (!products.length) throw new Error('Adicione pelo menos um produto antes de exportar para o site.');
      const file = buildWeasyCatalogXlsx(products, {
        categoryPath: siteCategory,
        publicationStatus: siteStatus,
        imageExtension: siteImageExtension
      });
      downloadBlob(new Blob([file as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `rosita-weasy-produtos-${new Date().toISOString().slice(0, 10)}.xlsx`);
      setSiteError('');
      setSiteOpen(false);
    } catch (error) {
      setSiteError(error instanceof Error ? error.message : 'Não foi possível gerar o ficheiro Weasy.');
    }
  };

  return (
    <div className="app-frame">
      <aside className={`sidebar ${mobileNav ? 'is-open' : ''}`}>
        <div className="brand"><span className="brand-mark"><ScanLine size={20} /></span><span>StockSnap<small>Rosita workspace</small></span></div>
        <nav aria-label="Navegação principal">
          <p className="nav-label">Workspace</p>
          <a className="active" href="#capture"><LayoutGrid size={18} /><span className="nav-text">Visão geral</span></a>
          <a href="#products"><Boxes size={18} /><span className="nav-text">Produtos</span><span className="nav-count">{inventory.catalog.length}</span></a>
          <a href="#capture" onClick={startNewLot}><Camera size={18} /><span className="nav-text">Nova captura</span></a>
          <a href="#activity"><BarChart3 size={18} /><span className="nav-text">Movimentos</span></a>
          <p className="nav-label nav-section">Gestão</p>
          <a href="#settings" onClick={(event) => { event.preventDefault(); setSettingsOpen(true); setMobileNav(false); }}><Settings size={18} /><span className="nav-text">Definições</span></a>
          <a href="#help"><CircleHelp size={18} /><span className="nav-text">Ajuda</span></a>
        </nav>
        <div className="sidebar-foot">
          <div className="user-avatar">SR</div>
          <div><strong>Sapataria Rosita</strong><small>Plano demonstração</small></div>
          <ChevronDown size={15} />
        </div>
      </aside>

      {mobileNav && <button className="nav-scrim" aria-label="Fechar menu" onClick={() => setMobileNav(false)} />}

      <div className="workspace">
        <header className="topbar">
          <button className="menu-button" aria-label="Abrir menu" onClick={() => setMobileNav(true)}><Menu size={20} /></button>
          <div className="search"><Search size={17} /><span>Pesquisar produtos, referências…</span><kbd>⌘ K</kbd></div>
          <div className="top-actions"><button className="button ghost"><CircleHelp size={17} /> <span>Ajuda</span></button><button className="button primary" onClick={addManualProduct}><Plus size={17} /> Novo produto</button></div>
        </header>

        <main className="content">
          <section className="page-heading">
            <div><p className="breadcrumb">Inventário <span>/</span> Captura inteligente</p><h1>Transforme uma foto em stock.</h1><p>Extraia produtos, reveja os dados e confirme a entrada — num único fluxo.</p></div>
            <div className="live-chip"><span /> OCR local e privado</div>
          </section>

          {storageWarning && <div className="storage-warning" role="alert"><CircleHelp size={17} /><span>{storageWarning}</span></div>}

          <section className="stats" aria-label="Resumo do lote">
            <article><span className="stat-icon blue"><Boxes size={19} /></span><div><small>Produtos detetados</small><strong>{rows.length}</strong><em>{totals.items} unidades no lote</em></div></article>
            <article><span className="stat-icon violet"><Sparkles size={19} /></span><div><small>Confiança média</small><strong>{Math.round(totals.avgConfidence * 100)}%</strong><em>Revisão humana ativa</em></div></article>
            <article><span className="stat-icon green"><PackageCheck size={19} /></span><div><small>Valor estimado</small><strong>{currency.format(totals.value)}</strong><em>Com base no preço unitário</em></div></article>
          </section>

          <section className="workflow" aria-label="Etapas do processo">
            <div className="step complete"><span><Check size={14} /></span><p><small>PASSO 1</small>Capturar</p></div><i />
            <div className="step active"><span>2</span><p><small>PASSO 2</small>Extrair dados</p></div><i />
            <div className="step"><span>3</span><p><small>PASSO 3</small>Rever produtos</p></div><i />
            <div className="step"><span>4</span><p><small>PASSO 4</small>Confirmar stock</p></div>
          </section>

          <section className="work-grid" id="capture">
            <article className="card capture-card">
              <div className="card-head"><div><span className="section-icon"><Camera size={19} /></span><div><h2>Origem dos produtos</h2><p>Fotografe ou carregue um documento.</p></div></div><span className="secure-label">Processado neste dispositivo</span></div>

              <label className={`upload-zone ${previewUrl ? 'has-image' : ''}`}>
                {previewUrl ? <><img src={previewUrl} alt="Pré-visualização do produto" /><span className="replace-photo"><Camera size={16} /> Substituir foto</span></> : <><span className="upload-icon"><UploadCloud size={27} /></span><strong>Arraste uma imagem ou clique para carregar</strong><p>Fotografia, etiqueta, fatura ou lista de produtos</p><small>PNG, JPG ou WEBP · Máximo 15 MB</small></>}
                <input type="file" accept="image/png,image/jpeg,image/webp" capture="environment" onChange={onImage} />
              </label>

              <div className="form-row">
                <label className="field"><span>Tipo de conteúdo</span><select value={scenario} onChange={(event) => setScenario(event.target.value as DemoScenario)}>{Object.entries(scenarioLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                <label className="field"><span>Idioma</span><select defaultValue="pt"><option value="pt">Português + Inglês</option></select></label>
              </div>

              <details className="text-details" open={!previewUrl}>
                <summary><FileText size={17} /> Introduzir lista manualmente <ChevronDown size={16} /></summary>
                <label className="field"><span>Texto reconhecido ou lista rápida</span><textarea value={freeText} onChange={(event) => setFreeText(event.target.value)} rows={5} /></label>
              </details>

              <div className="capture-actions">
                <button className="button secondary" onClick={() => parseText()} disabled={isReading}>Gerar a partir do texto</button>
                <button className="button primary analyse" onClick={readPhoto} disabled={isReading}>{isReading ? <span className="spinner" /> : <Sparkles size={18} />}{isReading ? 'A analisar…' : previewUrl ? 'Analisar fotografia' : 'Analisar texto'}<ArrowRight size={17} /></button>
              </div>
              <div className={`analysis-status ${isReading ? 'reading' : ''}`}><span>{isReading ? <span className="spinner small" /> : <CheckCircle2 size={16} />}</span><p><strong>{ocrStatus}</strong><small>Os resultados ficam editáveis antes de qualquer confirmação.</small></p></div>
            </article>

            <article className="card results-card" id="products">
              <div className="card-head results-head"><div><span className="section-icon purple"><ListFilter size={19} /></span><div><h2>Produtos extraídos</h2><p>{rows.length} linhas prontas para revisão.</p></div></div><div className="compact-actions"><button className="button export-button" title="Exportar Excel" onClick={downloadExcel}><FileSpreadsheet size={16} /> Excel</button><button className="button site-button" title="Exportar para rosita.pt / Weasy" onClick={() => { setSiteError(''); setSiteOpen(true); }}><Globe2 size={16} /> Site</button><button className="button sage-button" title="Exportar para Sage Loja / Retail" onClick={() => { setSageError(''); setSageOpen(true); }}><Download size={16} /> Sage</button><button className="icon-button" title="Exportar CSV" onClick={downloadCsv}><Download size={18} /></button><button className="button success" onClick={confirmLot} disabled={!rows.length}><CheckCircle2 size={17} /> Confirmar lote</button></div></div>

              {confirmed && <div className="confirmed"><span><CheckCircle2 size={18} /></span><div><strong>Lote confirmado{storageWarning ? ' nesta sessão' : ' e guardado'}</strong><small>{totals.items} unidades · {currency.format(totals.value)}</small></div><button className="button secondary" onClick={startNewLot}>Novo lote</button></div>}

              <div className="table-wrap">
                <table>
                  <thead><tr><th>Referência</th><th>Produto</th><th>Marca</th><th>Modelo</th><th>Tam./Formato</th><th>Cor/Variante</th><th>Qtd.</th><th>Preço</th><th>Conf.</th><th><span className="sr-only">Ações</span></th></tr></thead>
                  <tbody>{rows.map((row) => (
                    <tr key={row.id}>
                      <td><input className="mono" value={row.referencia} onChange={(e) => updateCell(row.id, 'referencia', e.target.value)} /></td>
                      <td><input className="product-input" title={row.designacao} value={row.designacao} onChange={(e) => updateCell(row.id, 'designacao', e.target.value)} /><small>{row.categoria}</small></td>
                      <td><input value={row.marca} onChange={(e) => updateCell(row.id, 'marca', e.target.value)} /></td>
                      <td><input className="mono model-input" value={row.modelo} onChange={(e) => updateCell(row.id, 'modelo', e.target.value)} /></td>
                      <td><input value={row.tamanho} onChange={(e) => updateCell(row.id, 'tamanho', e.target.value)} /></td>
                      <td><input value={row.cor} onChange={(e) => updateCell(row.id, 'cor', e.target.value)} /></td>
                      <td><input type="number" min="0" value={row.quantidade} onChange={(e) => updateCell(row.id, 'quantidade', e.target.value)} /></td>
                      <td><div className="price-input"><input type="number" min="0" step="0.01" value={row.precoUnitario} onChange={(e) => updateCell(row.id, 'precoUnitario', e.target.value)} /><span>€</span></div></td>
                      <td><span className={`confidence ${row.confianca >= .8 ? 'high' : 'medium'}`}><i />{Math.round(row.confianca * 100)}%</span></td>
                      <td><div className="row-actions"><button className="row-action add-variant" title="Adicionar variante" aria-label={`Adicionar variante de ${row.designacao}`} onClick={() => addProductVariant(row)}><CopyPlus size={14} /></button><button className="row-action" title="Remover produto" aria-label={`Remover ${row.designacao}`} onClick={() => removeProduct(row.id)}><Trash2 size={14} /></button></div></td>
                    </tr>
                  ))}{!rows.length && <tr><td colSpan={10}><div className="empty-table"><Boxes size={22} /><strong>Nenhum produto neste rascunho</strong><span>Carregue uma fotografia, analise o texto ou crie um produto manual.</span><button className="button secondary" onClick={addManualProduct}><Plus size={15} /> Adicionar produto</button></div></td></tr>}</tbody>
                </table>
              </div>

              <div className="review-note"><Pencil size={17} /><p><strong>Confirmação humana incluída</strong><span>Campos com menor confiança devem ser revistos antes da entrada em stock.</span></p></div>
            </article>
          </section>

          <section className="activity-section card" id="activity">
            <div className="activity-head">
              <div><span className="section-icon green"><BarChart3 size={19} /></span><div><h2>Histórico de movimentos</h2><p>Entradas confirmadas e guardadas neste dispositivo.</p></div></div>
              <div className="catalog-summary"><span><strong>{inventory.catalog.length}</strong> produtos em catálogo</span><span><strong>{inventory.movements.length}</strong> movimentos</span></div>
            </div>
            {inventory.movements.length ? <div className="movement-list">{inventory.movements.slice(0, 6).map((movement) => (
              <article className="movement-row" key={movement.id}>
                <span className="movement-icon"><PackageCheck size={17} /></span>
                <div><strong>Entrada de stock</strong><small>{new Date(movement.createdAt).toLocaleString('pt-PT', { dateStyle: 'medium', timeStyle: 'short' })}</small></div>
                <span>{movement.productCount} produtos</span><span>{movement.units} unidades</span><b>{currency.format(movement.value)}</b>
              </article>
            ))}</div> : <div className="activity-empty"><BarChart3 size={22} /><div><strong>Ainda não existem movimentos</strong><span>O primeiro aparecerá aqui quando confirmar um lote.</span></div></div>}
          </section>

          <footer className="app-footer"><span>StockSnap Rosita · Demonstração profissional</span><span>Os dados não saem deste dispositivo</span></footer>
        </main>
      </div>

      {sageOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSageOpen(false); }}>
        <section className="sage-modal" role="dialog" aria-modal="true" aria-labelledby="sage-title">
          <header><div><span className="sage-logo">S</span><div><h2 id="sage-title">Exportar para Sage Loja</h2><p>Prepare os artigos para Sage Retail / loja.</p></div></div><button className="icon-button" aria-label="Fechar definições Sage" onClick={() => setSageOpen(false)}><X size={18} /></button></header>
          <div className="sage-body">
            <div className="sage-profile"><strong>Sage Loja / Retail · Artigos</strong><span>CSV mapeável: ItemID, descrições, família, variante, quantidade e PVP1</span></div>
            <div className="sage-fields">
              <label className="field"><span>Perfil Sage</span><select value="sage-retail-items" disabled><option value="sage-retail-items">Sage Loja / Retail — Artigos</option></select></label>
              <label className="field"><span>Linha de preço</span><input type="number" min="1" value={sagePriceLine} onChange={(event) => setSagePriceLine(Number(event.target.value))} /></label>
              <label className="field"><span>Separador decimal</span><select value={sageDecimal} onChange={(event) => setSageDecimal(event.target.value as ',' | '.')}><option value=",">Vírgula (29,90)</option><option value=".">Ponto (29.90)</option></select></label>
              <label className="field"><span>Família Sage por omissão</span><input value={sageFamily} placeholder="Usar categoria do produto" onChange={(event) => setSageFamily(event.target.value)} /></label>
            </div>
            <div className="sage-facts"><span><CheckCircle2 size={14} /> PVP tratado como preço com IVA</span><span><CheckCircle2 size={14} /> UTF-8 e ponto e vírgula</span><span><CircleHelp size={14} /> Quantidade requer movimento de stock</span></div>
            <div className="sage-warning"><CircleHelp size={17} /><p><strong>É um ficheiro de preparação, não uma importação universal</strong><span>A API oficial do Sage Retail cria artigos e preços, mas requer módulo X/licenciamento e o stock é uma operação separada. Valide este mapeamento com o técnico Sage da loja ou numa empresa de teste antes de importar.</span></p></div>
            {sageError && <div className="sage-error">{sageError}</div>}
          </div>
          <footer><span>{inventory.catalog.length || rows.length} artigos serão preparados</span><div><button className="button secondary" onClick={() => setSageOpen(false)}>Cancelar</button><button className="button sage-button" onClick={downloadSage}><Download size={16} /> Gerar CSV Sage Loja</button></div></footer>
        </section>
      </div>}

      {siteOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSiteOpen(false); }}>
        <section className="sage-modal site-modal" role="dialog" aria-modal="true" aria-labelledby="site-title">
          <header><div><span className="site-logo"><Globe2 size={20} /></span><div><h2 id="site-title">Exportar para rosita.pt</h2><p>Prepare o catálogo para a loja online Weasy.</p></div></div><button className="icon-button" aria-label="Fechar definições do site" onClick={() => setSiteOpen(false)}><X size={18} /></button></header>
          <div className="sage-body">
            <div className="site-profile"><strong>Weasy Gold · Produtos com variações</strong><span>XLSX real com folhas Produtos e Variacoes</span></div>
            <div className="sage-fields">
              <label className="field"><span>Perfil do site</span><select value="weasy-catalog" disabled><option value="weasy-catalog">rosita.pt — Weasy</option></select></label>
              <label className="field"><span>Estado inicial</span><select value={siteStatus} onChange={(event) => setSiteStatus(event.target.value as 'Rascunho' | 'Publicado')}><option value="Rascunho">Rascunho — rever antes de publicar</option><option value="Publicado">Publicado</option></select></label>
              <label className="field"><span>Categoria Weasy por omissão</span><input value={siteCategory} placeholder="Usar categoria do produto" onChange={(event) => setSiteCategory(event.target.value)} /></label>
              <label className="field"><span>Formato dos nomes de imagem</span><select value={siteImageExtension} onChange={(event) => setSiteImageExtension(event.target.value as 'webp' | 'jpg' | 'png')}><option value="webp">WEBP — usado atualmente no site</option><option value="jpg">JPG</option><option value="png">PNG</option></select></label>
            </div>
            <div className="site-variants"><span>Tamanho PT/EU</span><span>Cor</span><span>SKU por variante</span><span>Stock por variante</span></div>
            <div className="sage-warning site-warning"><CircleHelp size={17} /><p><strong>Importação assistida e revista</strong><span>Na Weasy, instale a app “Importação Ficheiro Excel”, descarregue primeiro o ficheiro-base e confirme a correspondência dos campos. O Excel Gold separa produtos-base e variantes; não publica nem altera o site automaticamente.</span></p></div>
            <div className="site-image-note"><FileSpreadsheet size={16} /><p><strong>Imagens preparadas por referência</strong><span>O ficheiro inclui quatro nomes por SKU: referência.webp, referência_1.webp, referência_2.webp e referência_3.webp. Confirme no modelo Weasy se o importador espera nomes de ficheiro ou URLs.</span></p></div>
            {siteError && <div className="sage-error">{siteError}</div>}
          </div>
          <footer><span>{inventory.catalog.length || rows.length} variantes serão preparadas em modo {siteStatus.toLowerCase()}</span><div><button className="button secondary" onClick={() => setSiteOpen(false)}>Cancelar</button><button className="button site-button" onClick={downloadWebsite}><FileSpreadsheet size={16} /> Gerar Excel Weasy</button></div></footer>
        </section>
      </div>}

      {settingsOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false); }}>
        <section className="sage-modal settings-modal" role="dialog" aria-modal="true" aria-labelledby="weasy-settings-title">
          <header><div><span className="site-logo"><Settings size={20} /></span><div><h2 id="weasy-settings-title">Definições</h2><p>Serviço de IA e exportação Weasy.</p></div></div><button className="icon-button" aria-label="Fechar definições" onClick={() => setSettingsOpen(false)}><X size={18} /></button></header>
          <div className="settings-body">
            <div className="sage-fields">
              <label className="field"><span>Serviço de IA na nuvem (URL do proxy — opcional)</span><input value={remoteAiUrl} placeholder="https://stocksnap-ai-proxy.exemplo.workers.dev" onChange={(event) => setRemoteAiUrl(event.target.value)} /></label>
            </div>
            <div className="sage-facts">
              {visionEndpoint
                ? <span><CheckCircle2 size={14} /> IA ativa: {visionEndpoint.model} · {visionEndpoint.remote ? 'nuvem (proxy)' : 'local (Ollama)'}</span>
                : <span><CircleHelp size={14} /> Sem serviço de IA detetado — as fotografias usam OCR de texto</span>}
            </div>

            <div className="settings-demo-banner"><span>DEMO</span><div><strong>Demonstração segura para o cliente</strong><small>Nesta fase, carregar um ficheiro apenas apresenta o percurso e um mapeamento ilustrativo. Nada é enviado, importado ou publicado.</small></div></div>

            <div className="customer-guide">
              <article><b>1</b><div><strong>Descarregar o modelo</strong><span>No backoffice Weasy: Apps → Importação Ficheiro Excel → Configurar → descarregar ficheiro-base.</span></div></article>
              <article><b>2</b><div><strong>Carregar na StockSnap</strong><span>Selecione o `.xlsx` para demonstrar como os campos da Rosita seriam associados.</span></div></article>
              <article><b>3</b><div><strong>Rever antes de exportar</strong><span>Confirme referências, modelos, números, cores, stock e PVP. A publicação continua manual.</span></div></article>
            </div>

            <label className="weasy-template-upload">
              <input type="file" accept=".xlsx,.xls" onChange={(event) => { const file = event.target.files?.[0]; if (file) { setWeasyTemplateName(file.name); setShowDemoMapping(true); } }} />
              <span className="upload-icon"><UploadCloud size={22} /></span>
              <div><strong>Carregar ficheiro-base Weasy</strong><span>{weasyTemplateName || 'Arraste ou selecione um ficheiro .xlsx do backoffice'}</span></div>
              <em>Escolher ficheiro</em>
            </label>

            <div className="demo-choice"><span>Não tem o ficheiro agora?</span><button className="button secondary" onClick={() => { setWeasyTemplateName('modelo-weasy-demonstracao.xlsx'); setShowDemoMapping(true); }}>Usar modelo de demonstração</button></div>

            {showDemoMapping && <div className="mapping-preview">
              <header><div><CheckCircle2 size={17} /><div><strong>Pré-visualização do mapeamento</strong><span>{weasyTemplateName} · demonstração</span></div></div><span className="demo-status">PRONTO PARA REVER</span></header>
              <div className="mapping-grid">
                <span>StockSnap</span><span>Campo sugerido na Weasy</span>
                <b>Referência</b><em>Referência / SKU</em>
                <b>Modelo</b><em>Chave do produto</em>
                <b>Tamanho</b><em>Tamanho PT/EU</em>
                <b>Cor</b><em>Cor</em>
                <b>Quantidade</b><em>Stock por variante</em>
                <b>Preço unitário</b><em>PVP com IVA</em>
              </div>
              <p><CircleHelp size={14} /> As sugestões terão de ser confirmadas contra os cabeçalhos reais do ficheiro-base da conta Rosita.</p>
            </div>}
          </div>
          <footer><span>Configuração local · nenhuma alteração no site</span><div><button className="button secondary" onClick={() => setSettingsOpen(false)}>Fechar</button><button className="button site-button" onClick={() => { setSettingsOpen(false); setSiteOpen(true); }}><Globe2 size={16} /> Ver exportação Site</button></div></footer>
        </section>
      </div>}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
