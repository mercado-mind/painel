from pathlib import Path

path = Path("src/components/MLAdCreationDialog.tsx")
text = path.read_text(encoding="utf-8")

old_step4 = """                                                    onClick={() => {
                                                        if (categoryAttributes.some(a => a.id === 'SIZE_GRID_ID')) {
                                                            setCreationStep(5);
                                                        } else {
                                                            setCreationStep(6);
                                                        }
                                                    }}"""

new_step4 = """                                                    onClick={async () => {
                                                        if (categoryAttributes.some(a => a.id === 'SIZE_GRID_ID')) {
                                                            setCreationStep(5);
                                                            setLoadingStepData(true);
                                                            try {
                                                                const domainId = currentCategoryDetails?.settings?.catalog_domain || currentCategoryDetails?.domain_id || scratchData.category_id;
                                                                const gridFilterAttrs = categoryAttributes
                                                                    .filter(a => checkTag(a, 'grid_template_required') || checkTag(a, 'grid_filter') || checkTag(a, 'size_grid_filter'))
                                                                    .map(a => {
                                                                        const filled = manualAttributes[a.id];
                                                                        if (!filled) return null;
                                                                        const sourceValues = Array.isArray(filled) ? filled : [filled];
                                                                        const values = sourceValues
                                                                            .map((v: any) => ({
                                                                                ...(v?.value_id ? { id: String(v.value_id) } : {}),
                                                                                ...(v?.value_name ? { name: String(v.value_name) } : {})
                                                                            }))
                                                                            .filter((v: any) => v.id || v.name);
                                                                        return values.length > 0 ? { id: a.id, values } : null;
                                                                    })
                                                                    .filter(Boolean);

                                                                console.log('[SizeGrid] Buscando guias', {
                                                                    owner_id: selectedOwnerId,
                                                                    domain_id: domainId,
                                                                    attributes: gridFilterAttrs
                                                                });

                                                                const grids = await apiPost('/api/ml/size-grids', {
                                                                    owner_id: selectedOwnerId,
                                                                    domain_id: domainId,
                                                                    attributes: gridFilterAttrs
                                                                });

                                                                const normalizedGrids = Array.isArray(grids) ? grids : [];
                                                                console.log('[SizeGrid] Guias encontradas', normalizedGrids);
                                                                setSizeGrids(normalizedGrids);
                                                                setSelectedGridId("");
                                                            } catch (error: any) {
                                                                console.error('[SizeGrid] Erro ao buscar guias', error);
                                                                setSizeGrids([]);
                                                                setSelectedGridId("");
                                                                toast({
                                                                    title: "Erro ao buscar guias de tamanhos",
                                                                    description: error?.message || "Não foi possível consultar as guias do Mercado Livre.",
                                                                    variant: "destructive"
                                                                });
                                                            } finally {
                                                                setLoadingStepData(false);
                                                            }
                                                        } else {
                                                            setCreationStep(6);
                                                        }
                                                    }}"""

if old_step4 not in text:
    raise SystemExit("Step 4 target block not found; aborting without changes")
text = text.replace(old_step4, new_step4, 1)

old_step5 = """                                                        onChange={(val) => {
                                                            const grid = sizeGrids.find((g: any) => {
                                                                const composite = `${g.names?.MLB || g.names?.MLA || g.id} – ${g.type === 'SPECIFIC' ? 'Personalizada' : g.type === 'BRAND' ? 'Marca' : 'Padrão'}`;
                                                                return composite === val || g.id === val;
                                                            });
                                                            if (!grid) return;
                                                            const gridId = grid.id;
                                                            setSelectedGridId(gridId);
                                                            const firstRowId = grid?.rows?.[0]?.id;

                                                            setManualAttributes(prev => {
                                                                const n = { ...prev };
                                                                if (gridId) {
                                                                    n.SIZE_GRID_ID = { value_id: gridId, value_name: gridId };
                                                                    if (firstRowId) n.SIZE_GRID_ROW_ID = { value_id: firstRowId, value_name: firstRowId };
                                                                    else delete n.SIZE_GRID_ROW_ID;
                                                                } else {
                                                                    delete n.SIZE_GRID_ID;
                                                                    delete n.SIZE_GRID_ROW_ID;
                                                                }
                                                                return n;
                                                            });
                                                        }}"""

new_step5 = """                                                        onChange={async (val) => {
                                                            const grid = sizeGrids.find((g: any) => {
                                                                const composite = `${g.names?.MLB || g.names?.MLA || g.id} – ${g.type === 'SPECIFIC' ? 'Personalizada' : g.type === 'BRAND' ? 'Marca' : 'Padrão'}`;
                                                                return composite === val || String(g.id) === String(val);
                                                            });
                                                            if (!grid) return;

                                                            const gridId = String(grid.id);
                                                            setSelectedGridId(gridId);
                                                            setManualAttributes(prev => {
                                                                const n = { ...prev };
                                                                n.SIZE_GRID_ID = { value_name: gridId };
                                                                delete n.SIZE_GRID_ROW_ID;
                                                                return n;
                                                            });

                                                            setLoadingStepData(true);
                                                            try {
                                                                console.log('[SizeGrid] Buscando detalhes da guia', gridId);
                                                                const detail = await apiGet(`/api/ml/size-grids/${encodeURIComponent(gridId)}`, {
                                                                    owner_id: selectedOwnerId
                                                                });
                                                                console.log('[SizeGrid] Detalhes da guia', detail);

                                                                if (detail && typeof detail === 'object') {
                                                                    setSizeGrids(prev => prev.map((item: any) =>
                                                                        String(item.id) === gridId ? { ...item, ...detail } : item
                                                                    ));
                                                                }
                                                            } catch (error: any) {
                                                                console.error('[SizeGrid] Erro ao buscar detalhes da guia', error);
                                                                toast({
                                                                    title: "Erro ao carregar a guia",
                                                                    description: error?.message || "A guia foi encontrada, mas não foi possível carregar os tamanhos.",
                                                                    variant: "destructive"
                                                                });
                                                            } finally {
                                                                setLoadingStepData(false);
                                                            }
                                                        }}"""

if old_step5 not in text:
    raise SystemExit("Step 5 target block not found; aborting without changes")
text = text.replace(old_step5, new_step5, 1)

path.write_text(text, encoding="utf-8")
print("Focused size-grid patch applied successfully")
