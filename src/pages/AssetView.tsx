import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { apiGet } from "@/lib/api";

export default function AssetView() {
  const { id } = useParams();
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const fetchAsset = async () => {
      try {
        const data = await apiGet(`/api/ia/asset-info/${id}`);
        setUrl(data.image_url);
      } catch (err) {
        console.error("Erro ao carregar asset:", err);
      }
    };
    if (id) fetchAsset();
  }, [id]);

  if (!url) return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', fontFamily: 'sans-serif', color: '#666', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '2px' }}>Carregando...</div>;

  return (
    <div style={{ margin: 0, padding: 0, background: '#f8fafc', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <img src={url} style={{ maxWidth: '100%', maxHeight: '100vh', boxShadow: '0 20px 50px rgba(0,0,0,0.1)' }} alt="MM Asset" />
    </div>
  );
}
