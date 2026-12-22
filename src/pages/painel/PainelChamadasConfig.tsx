import { avisarVideoAtualizado } from '@/lib/painelChamadas';
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/contexts/PermissionsContext";
import { Link } from "react-router-dom";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Copy, ExternalLink, Save } from "lucide-react";
import { toast } from "sonner";
import { linkPainelTV, playlistPainel, videoPrincipalPainel } from '@/lib/painelVideo';
import { PainelAudioModeSelect } from '@/components/painel/PainelAudioModeSelect';
import type { PainelAudioMode } from '@/lib/painelAudioMode';

const CONFIG_KEY = "painel_tv";

export default function PainelChamadasConfig() {
  const { user, isGlobalAdmin } = useAuth();
  const { can, loading } = usePermissions();
  const restrito = !!user?.unidadeId && !isGlobalAdmin;
  const [unidades, setUnidades] = useState<{ id: string; nome: string }[]>([]);
  const [unidade, setUnidade] = useState(user?.unidadeId || "");
  const [videos, setVideos] = useState<Record<string, string>>({});
  const [video, setVideo] = useState("");
  const [playlists, setPlaylists] = useState<Record<string, string[]>>({});
  const [salvando, setSalvando] = useState(false);
  const [audioMode, setAudioMode] = useState<PainelAudioMode>('navegador');
  const isMaster = user?.role === "master";

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("unidades").select("id,nome,custom_data").eq("ativo", true).order("nome"),
      supabase.from("system_config").select("configuracoes").eq("id", "default").maybeSingle(),
    ]).then(([{ data }, { data: config }]) => {
      if (!active) return;
      const lista = ((data as any) || []) as { id: string; nome: string }[];
      const visible = restrito ? lista.filter(u => u.id === user?.unidadeId) : lista;
      setUnidades(visible);
      if (!unidade && visible[0]) setUnidade(visible[0].id);
      const legacy = (config?.configuracoes as any)?.[CONFIG_KEY]?.videos || {};
      const lists = Object.fromEntries((data || []).map(u => [u.id, playlistPainel((u.custom_data as any) || {}, legacy[u.id])]));
      setPlaylists(lists); setVideos(Object.fromEntries(Object.entries(lists).map(([id, list]) => [id, list[0] || ''])));
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { setVideo(videos[unidade] || ""); }, [unidade, videos]);

  const link = useMemo(() => {
    return linkPainelTV(window.location.origin, unidade, audioMode);
  }, [unidade, audioMode]);

  const salvar = async () => {
    if (!isMaster || !unidade || (restrito && unidade !== user?.unidadeId)) return;
    const v = video.trim();
    if (v && !/^https:\/\/.+/i.test(v)) { toast.error("Informe um endereço https:// de vídeo MP4."); return; }
    setSalvando(true);
    try {
      const { data: cur, error: readError } = await supabase.from('unidades').select('custom_data').eq('id', unidade).single();
      if (readError) throw readError;
      const cd = (cur?.custom_data as Record<string, unknown>) || {};
      const current = playlistPainel(cd, playlists[unidade]?.[0]);
      const next = videoPrincipalPainel(current, v);
      // Same playlist semantics; merge only the video keys in the unit transaction.
      const result = await supabase.rpc('salvar_estrutura_unidade' as any, {
        p_action: 'video', p_id: unidade, p_unit: '',
        p_data: { video_urls: next }, p_expected: cd,
      } as any);
      if (result.error) throw result.error;
      if (result.data !== unidade) throw new Error('Servidor não confirmou o salvamento.');
      setPlaylists(old => ({ ...old, [unidade]: next }));
      setVideos(old => ({ ...old, [unidade]: next[0] || '' }));
      toast.success("Vídeo de espera salvo. A TV atualiza sozinha."); void avisarVideoAtualizado(unidade);
    } catch {
      toast.error("Não foi possível salvar o vídeo.");
    } finally { setSalvando(false); }
  };

  const copiar = async () => {
    try { await navigator.clipboard.writeText(link); toast.success("Link copiado."); }
    catch { toast.error("Copie o link manualmente."); }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Painel de Chamadas (TV)" subtitle="Gere o link da TV da recepção e configure o vídeo de espera." />
      {!loading && user?.ativo && user.unidadeId && (can("agenda","can_execute") || can("fila","can_execute") || can("atendimento","can_execute")) && <Button asChild variant="outline"><Link to="/integracao-pec" target="_blank" rel="noopener noreferrer">Integração PEC (piloto)</Link></Button>}
      <Card>
        <CardContent className="space-y-5 p-6">
          <div className="space-y-2">
            <Label>Unidade</Label>
            <select value={unidade} onChange={(e) => setUnidade(e.target.value)} disabled={restrito}
              className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm">
              {unidades.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
            </select>
          </div>

          <div className="space-y-2">
            <Label>Vídeo principal de espera (endereço MP4, opcional)</Label>
            <div className="flex gap-2">
              <Input value={video} onChange={(e) => setVideo(e.target.value)} placeholder="https://.../video.mp4" disabled={!isMaster} />
              {isMaster && <Button onClick={salvar} disabled={salvando || !unidade}><Save className="w-4 h-4 mr-1" />Salvar</Button>}
            </div>
            <p className="text-xs text-muted-foreground">O vídeo toca sem som. Os demais vídeos da lista são preservados; ao limpar este campo, o próximo passa a ser o principal. Gerencie a lista completa em Unidades e Salas. Somente o Master altera.</p>
          </div>

          <div className="max-w-md space-y-2">
            <PainelAudioModeSelect id="link-painel-audio" value={audioMode} onChange={setAudioMode} />
            <p className="text-xs text-muted-foreground">O MP3 Neural usa locução feminina gerada por IA quando o serviço está habilitado e a TV possui sessão autorizada. Se indisponível, usa a voz do navegador ou MP3 local de reserva. Sem sessão, mantém MP3 local. Não grava áudio no banco. Os links anteriores e a voz padrão do navegador permanecem iguais. A voz efetivamente usada aparece no painel.</p>
          </div>
          <div className="space-y-2">
            <Label>Link da TV</Label>
            <div className="flex gap-2">
              <Input readOnly value={unidade ? link : ""} />
              <Button variant="outline" onClick={copiar} disabled={!unidade}><Copy className="w-4 h-4 mr-1" />Copiar</Button>
              <Button variant="outline" onClick={() => window.open(link, "_blank")} disabled={!unidade}><ExternalLink className="w-4 h-4 mr-1" />Abrir</Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Na TV Samsung: abra o navegador, cole o link, salve como favorito e toque em "Clique para ativar o áudio".
              Para diagnóstico, acrescente <code>&amp;debug=true</code> ao final do link.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
