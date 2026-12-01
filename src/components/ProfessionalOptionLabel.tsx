import { professionalDescription, type ProfessionalPresentationSource } from '@/lib/professionalPresentation';

export default function ProfessionalOptionLabel({ professional, includeCouncil = true }: {
  professional?: ProfessionalPresentationSource;
  includeCouncil?: boolean;
}) {
  if (!professional) return <span>Selecionar</span>;
  const description = professionalDescription(professional, includeCouncil);
  return <span className="flex min-w-0 flex-1 flex-col whitespace-normal text-left [overflow-wrap:anywhere]">
    <span className="block font-medium">{professional.nome}</span>
    {description && <span className="block text-xs font-normal text-muted-foreground">{description}</span>}
  </span>;
}
