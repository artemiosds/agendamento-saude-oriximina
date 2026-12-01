import { useMemo } from 'react';
import IdentitySelect from '@/components/ui/identity-select';
import { professionalDescription, professionalSearchText, type ProfessionalPresentationSource } from '@/lib/professionalPresentation';

interface ProfessionalPickerProps {
  professionals: readonly (ProfessionalPresentationSource & { id: string; nome: string })[];
  value: string;
  onValueChange: (value: string) => void;
  emptyValue?: string;
  emptyLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  includeCouncil?: boolean;
}
export default function ProfessionalPicker({ professionals, value, onValueChange, emptyValue, emptyLabel, placeholder = 'Selecione o profissional', disabled, id, includeCouncil = true }: ProfessionalPickerProps) {
  const options = useMemo(() => [
    ...(emptyValue !== undefined ? [{ value: emptyValue, label: emptyLabel || 'Qualquer profissional' }] : []),
    ...professionals.map(professional => ({
      value: professional.id,
      label: professional.nome,
      description: professionalDescription(professional, includeCouncil),
      keywords: [professionalSearchText(professional)],
    })),
  ], [professionals, emptyValue, emptyLabel, includeCouncil]);
  return <IdentitySelect options={options} value={value} onValueChange={onValueChange} placeholder={placeholder}
    searchPlaceholder="Buscar nome, ocupação, CBO ou conselho…" disabled={disabled} id={id} />;
}
