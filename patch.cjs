const fs = require('fs');
let content = fs.readFileSync('src/pages/Index.tsx', 'utf-8');

const fromStr = `{creationStep === 5 && (
                                            <div className="space-y-6 animate-in fade-in slide-in-from-right-4">
                                                <div className="space-y-4">
                                                    <Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 5: Imagens e Descrição</Label>
                                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                                                        {scratchData.images.map((img, idx) => (`;

const splitStr1 = `                                                </div>
                                                <div className="space-y-1">
                                                    <Label className="text-[10px] font-black uppercase text-slate-500">Descrição Textual</Label>`;

const replacementStart = `{creationStep === 5 && (
                                            <div className="space-y-6 animate-in fade-in slide-in-from-right-4">
                                                
                                                {/* INICIO BLOCO VARIACOES */}
                                                {hasVariations ? (
                                                    <div className="space-y-8">
                                                        <div className="flex items-center justify-between">
                                                            <div className="space-y-1">
                                                                <Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 5: Variações (Cores e Tamanhos)</Label>
                                                                <p className="text-[10px] text-slate-500 font-medium">Crie grupos para cada cor ou estampa. Dentro deles, adicione os tamanhos disponíveis.</p>
                                                            </div>
                                                            <Button variant="outline" size="sm" onClick={() => {
                                                                setVariationsCards([...variationsCards, { id: Date.now().toString(), attributes: {}, images: [], sizes: [] }]);
                                                            }} className="rounded-xl border-primary text-primary hover:bg-primary/5 font-black uppercase tracking-wider shadow-sm transition-all">+ Novo Bloco (Ex: Cor)</Button>
                                                        </div>
                                                        {variationsCards.map((card, cIndex) => (
                                                            <div key={card.id} className="p-6 border border-slate-200 bg-white rounded-3xl shadow-sm relative space-y-6 overflow-hidden">
                                                                <div className="absolute top-0 left-0 w-2 h-full bg-primary" />
                                                                <div className="flex items-center justify-between">
                                                                    <h3 className="font-black text-slate-800 text-sm flex items-center gap-2">Variação {cIndex + 1}</h3>
                                                                    {variationsCards.length > 0 && (
                                                                        <button onClick={() => {
                                                                            const n = [...variationsCards]; n.splice(cIndex, 1); setVariationsCards(n);
                                                                        }} className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"><Trash2 className="h-5 w-5" /></button>
                                                                    )}
                                                                </div>
                                                                
                                                                {/* Eixos da Variacao */}
                                                                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                                                                    {categoryAttributes.filter(a => a.tags?.allow_variations && a.id !== 'SIZE').map(attr => (
                                                                        <div key={attr.id} className="space-y-1">
                                                                            <Label className="text-[10px] font-black uppercase text-slate-500">{attr.name} (obrigatório)</Label>
                                                                            {attr.values && attr.values.length > 0 ? (
                                                                                <select
                                                                                    className="w-full h-11 text-xs rounded-xl bg-slate-50 border border-slate-200 px-3 font-semibold focus:ring-1 focus:ring-primary outline-none"
                                                                                    value={card.attributes[attr.id] || ""}
                                                                                    onChange={e => {
                                                                                        const n = [...variationsCards];
                                                                                        n[cIndex].attributes[attr.id] = e.target.value;
                                                                                        setVariationsCards(n);
                                                                                    }}
                                                                                >
                                                                                    <option value="">Selecione a {attr.name.toLowerCase()}...</option>
                                                                                    {attr.values.map((v: any) => <option key={v.id} value={v.name}>{v.name}</option>)}
                                                                                </select>
                                                                            ) : (
                                                                                <Input
                                                                                    className="h-11 text-xs rounded-xl bg-slate-50 border-slate-200 font-semibold"
                                                                                    placeholder={\`Ex: \${attr.name}\`}
                                                                                    value={card.attributes[attr.id] || ""}
                                                                                    onChange={e => {
                                                                                        const n = [...variationsCards];
                                                                                        n[cIndex].attributes[attr.id] = e.target.value;
                                                                                        setVariationsCards(n);
                                                                                    }}
                                                                                />
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>

                                                                {/* Fotos da Variacao */}
                                                                <div className="space-y-2 pt-4 border-t border-slate-100">
                                                                    <Label className="text-[10px] font-black uppercase text-slate-500">Fotos desta Variação</Label>
                                                                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                                                                        {card.images.map((img, idx) => (
                                                                            <div key={idx} className="relative aspect-square rounded-lg border bg-white overflow-hidden group">
                                                                                {img.loading ? (
                                                                                    <Loader2 className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-5 w-5 animate-spin text-primary" />
                                                                                ) : (
                                                                                    <>
                                                                                        <img src={img.url} className="h-full w-full object-cover" />
                                                                                        <button onClick={() => {
                                                                                            const n = [...variationsCards]; n[cIndex].images.splice(idx, 1); setVariationsCards(n);
                                                                                        }} className="absolute top-1 right-1 p-1 bg-red-500 text-white rounded bg-opacity-80 opacity-0 group-hover:opacity-100"><Trash2 className="h-3 w-3" /></button>
                                                                                    </>
                                                                                )}
                                                                            </div>
                                                                        ))}
                                                                        {card.images.length < 10 && (
                                                                            <div className="relative aspect-square rounded-lg border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center cursor-pointer hover:bg-slate-100 p-2">
                                                                                <input type="file" multiple accept="image/*" className="absolute inset-0 opacity-0 cursor-pointer" onChange={async (e) => {
                                                                                    const files = e.target.files;
                                                                                    if (!files) return;
                                                                                    for (let i = 0; i < files.length; i++) {
                                                                                        const file = files[i];
                                                                                        const tempUrl = URL.createObjectURL(file);
                                                                                        setVariationsCards(curr => {
                                                                                            const n = [...curr];
                                                                                            n[cIndex].images.push({ id: "", url: tempUrl, loading: true });
                                                                                            return n;
                                                                                        });
                                                                                        try {
                                                                                            const fd = new FormData(); fd.append('file', file); fd.append('owner_id', selectedOwnerId);
                                                                                            const res = await apiPostMultipart('/api/ml/pictures/upload', fd);
                                                                                            if (res?.id) {
                                                                                                setVariationsCards(curr => {
                                                                                                    const n = [...curr];
                                                                                                    const imgRef = n[cIndex].images.find(img => img.url === tempUrl);
                                                                                                    if (imgRef) { imgRef.id = res.id; imgRef.loading = false; }
                                                                                                    return n;
                                                                                                });
                                                                                            }
                                                                                        } catch (err) {}
                                                                                    }
                                                                                    e.target.value = "";
                                                                                }} />
                                                                                <Plus className="h-5 w-5 text-slate-400 mb-1" />
                                                                                <span className="text-[8px] font-black uppercase text-center text-slate-400 leading-tight">Anexar</span>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>

                                                                {/* Tamanhos da Grid */}
                                                                <div className="space-y-3 pt-4 border-t border-slate-100">
                                                                    <div className="flex items-center justify-between">
                                                                        <Label className="text-[10px] font-black uppercase text-slate-500">Tamanhos Disponíveis</Label>
                                                                    </div>
                                                                    {card.sizes.map((sz, sIdx) => (
                                                                        <div key={sz.id} className="p-4 bg-slate-50 border border-slate-200 rounded-2xl grid grid-cols-2 md:grid-cols-4 gap-4 relative group">
                                                                            <button onClick={() => {
                                                                                const n = [...variationsCards]; n[cIndex].sizes.splice(sIdx, 1); setVariationsCards(n);
                                                                            }} className="absolute top-2 right-2 text-slate-400 hover:text-red-500 transition-colors"><Trash className="h-4 w-4" /></button>
                                                                            
                                                                            <div className="space-y-1">
                                                                                <Label className="text-[9px] font-bold text-slate-400 uppercase">Tamanho da Grid</Label>
                                                                                <select className="w-full h-10 text-xs rounded-xl bg-white border border-slate-200 px-3 font-bold" value={sz.sizeValue} onChange={e => {
                                                                                    const n = [...variationsCards];
                                                                                    const rowId = sizeGrids.find((g:any) => g.id === selectedGridId)?.rows?.find((r:any) => r.attributes?.some((a:any) => a.id === 'SIZE' && a.values?.[0]?.name === e.target.value))?.id;
                                                                                    n[cIndex].sizes[sIdx].sizeValue = e.target.value;
                                                                                    if (rowId) n[cIndex].sizes[sIdx].rowId = rowId;
                                                                                    setVariationsCards(n);
                                                                                }}>
                                                                                    <option value="">Selecione...</option>
                                                                                    {sizeGrids.find((g:any) => g.id === selectedGridId)?.rows?.map((r:any) => {
                                                                                        const sizeName = r.attributes?.find((a:any) => a.id === 'SIZE')?.values?.[0]?.name;
                                                                                        return sizeName ? <option key={r.id} value={sizeName}>{sizeName}</option> : null;
                                                                                    })}
                                                                                </select>
                                                                            </div>
                                                                            <div className="space-y-1">
                                                                                <Label className="text-[9px] font-bold text-slate-400 uppercase">Estoque *</Label>
                                                                                <Input type="number" className="h-10 text-xs rounded-xl font-bold bg-white" placeholder="Unid." value={sz.quantity} onChange={e => { const n = [...variationsCards]; n[cIndex].sizes[sIdx].quantity = e.target.value; setVariationsCards(n); }} />
                                                                            </div>
                                                                            <div className="space-y-1">
                                                                                <Label className="text-[9px] font-bold text-slate-400 uppercase">Cód. Univ (GTIN/EAN)</Label>
                                                                                <Input placeholder="EAN..." className="h-10 text-xs rounded-xl font-bold bg-white" value={sz.ean} onChange={e => { const n = [...variationsCards]; n[cIndex].sizes[sIdx].ean = e.target.value; setVariationsCards(n); }} />
                                                                            </div>
                                                                            <div className="space-y-1 pr-6">
                                                                                <Label className="text-[9px] font-bold text-slate-400 uppercase">SKU (Referência)</Label>
                                                                                <Input placeholder="PROD-XXX" className="h-10 text-xs rounded-xl font-bold bg-white" value={sz.sku} onChange={e => { const n = [...variationsCards]; n[cIndex].sizes[sIdx].sku = e.target.value; setVariationsCards(n); }} />
                                                                            </div>
                                                                        </div>
                                                                    ))}
                                                                    {card.sizes.length === 0 && <div className="text-center p-4 border border-dashed rounded-xl border-slate-200 text-slate-400 text-xs font-bold">Nenhum tamanho adicionado.</div>}
                                                                    <Button variant="outline" size="sm" onClick={() => {
                                                                        const n = [...variationsCards];
                                                                        n[cIndex].sizes.push({ id: Date.now().toString(), sizeValue: '', quantity: '1', sku: '', ean: '' });
                                                                        setVariationsCards(n);
                                                                    }} className="w-full h-11 rounded-xl border-2 border-dashed border-slate-300 text-slate-500 font-bold hover:bg-slate-50 bg-transparent">+ Adicionar Tamanho</Button>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                ) : (
                                                    <div className="space-y-4">
                                                        <Label className="text-sm font-bold uppercase tracking-wider text-slate-700">Passo 5: Imagens e Descrição</Label>
                                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                                                            {scratchData.images.map((img, idx) => (`;

let newContent = content;

// Replace exactly the Mídia E Descrição button
newContent = newContent.replace(
    `MÍDIA E DESCRIÇÃO
                                                        </Button>`,
    `{hasVariations ? 'VARIAÇÕES, MÍDIA E DESCRIÇÃO' : 'MÍDIA E DESCRIÇÃO'}
                                                        </Button>`
);

let startIdx = newContent.indexOf(fromStr);
if (startIdx !== -1) {
    let before = newContent.slice(0, startIdx);
    let after = newContent.slice(startIdx + fromStr.length);
    
    newContent = before + replacementStart + after;
    
    let textDescIdx = newContent.indexOf(splitStr1);
    
    if (textDescIdx !== -1) {
        let b2 = newContent.slice(0, textDescIdx);
        let a2 = newContent.slice(textDescIdx);
        
        let closeTags = `                                                        </div>
                                                    </div>
                                                )}
`;
        newContent = b2 + closeTags + a2;
    }
}

fs.writeFileSync('src/pages/Index.tsx', newContent, 'utf-8');
console.log('Patch aplicado com sucesso!');
