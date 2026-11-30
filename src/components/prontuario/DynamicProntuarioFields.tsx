import React from 'react';
import ClinicalOptionalField, { ClinicalOptionalGroup, hasClinicalValue } from './ClinicalOptionalField';

// Keep operational, result and urgent-care fields immediately available.
const ESSENTIAL_FIELDS = new Set(['contador_sessao', 'sinais_vitais_urgencia', 'conduta_rapida', 'encaminhamento', 'tipo_procedimento', 'resultado', 'conduta_pos', 'procedimentos_realizados', 'intercorrencias']);
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { DebouncedInput } from '@/components/ui/debounced-input';
import { DebouncedTextarea } from '@/components/ui/debounced-textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { ProntuarioField } from '@/hooks/useProntuarioStructure';

interface DynamicProntuarioFieldsProps {
  fields: ProntuarioField[];
  values: any;
  onChange: (key: string, value: any) => void;
  errors?: Record<string, string>;
}

const DynamicProntuarioFields: React.FC<DynamicProntuarioFieldsProps> = ({
  fields,
  values,
  onChange,
  errors
}) => {
  if (!fields || fields.length === 0) return null;

  const optional = (field: ProntuarioField) => !ESSENTIAL_FIELDS.has(field.key);
  const foldedLabels = fields.filter(field => optional(field) && !field.obrigatorio
    && !errors?.[field.key] && !hasClinicalValue(values[field.key])).map(field => field.key === 'alergias' ? 'Alergias: não informadas' : field.label);

  return (
    <ClinicalOptionalGroup label="Informações complementares" labels={foldedLabels}>
    <div className="space-y-4">
      {fields.map((field) => {
        const value = values[field.key] || '';
        const error = errors?.[field.key];

        return (
          <ClinicalOptionalField key={field.id} label={field.label} value={values[field.key]} required={field.obrigatorio} error={error} optional={optional(field)}>
          <div className="space-y-1.5">
            <Label className="flex items-center gap-1">
              {field.label}
              {field.obrigatorio && <span className="text-destructive">*</span>}
            </Label>

            {field.tipo === 'textarea' && (
              <DebouncedTextarea
                rows={3}
                value={value}
                onChange={(e) => onChange(field.key, e.target.value)}
                placeholder={`Informe ${field.label.toLowerCase()}...`}
                className={error ? 'border-destructive' : ''}
              />
            )}

            {(field.tipo === 'text' || field.tipo === 'texto') && (
              <DebouncedInput
                value={value}
                onChange={(e) => onChange(field.key, e.target.value)}
                placeholder={`Informe ${field.label.toLowerCase()}...`}
                className={error ? 'border-destructive' : ''}
              />
            )}

            {(field.tipo === 'number' || field.tipo === 'numero') && (
              <DebouncedInput
                type="number"
                value={value}
                onChange={(e) => onChange(field.key, e.target.value)}
                className={error ? 'border-destructive' : ''}
              />
            )}

            {field.tipo === 'data' && (
              <Input
                type="date"
                value={value}
                onChange={(e) => onChange(field.key, e.target.value)}
                className={error ? 'border-destructive' : ''}
              />
            )}

            {field.tipo === 'select' && (
              <Select value={value} onValueChange={(v) => onChange(field.key, v)}>
                <SelectTrigger className={error ? 'border-destructive' : ''}>
                  <SelectValue placeholder="Selecione..." />
                </SelectTrigger>
                <SelectContent>
                  {field.opcoes?.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {opt}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {field.tipo === 'checkbox' && (
              <div className="flex flex-wrap gap-3 p-2 border rounded-md bg-muted/20">
                {field.opcoes?.map((opt) => {
                  const currentValues = Array.isArray(value) ? value : [];
                  const checked = currentValues.includes(opt);
                  return (
                    <div key={opt} className="flex items-center gap-2">
                      <Checkbox
                        id={`${field.id}-${opt}`}
                        checked={checked}
                        onCheckedChange={(c) => {
                          const next = c
                            ? [...currentValues, opt]
                            : currentValues.filter((v: string) => v !== opt);
                          onChange(field.key, next);
                        }}
                      />
                      <label htmlFor={`${field.id}-${opt}`} className="text-sm cursor-pointer">
                        {opt}
                      </label>
                    </div>
                  );
                })}
              </div>
            )}

            {error && <p className="text-[10px] text-destructive font-medium">{error}</p>}
          </div>
          </ClinicalOptionalField>
        );
      })}
    </div>
    </ClinicalOptionalGroup>
  );
};

// The structure hook returns a new array on each parent render, with stable field
// objects. Compare every displayed descriptor, value and error; never hide a real
// schema, required-field, option, callback or clinical value change.
export default React.memo(DynamicProntuarioFields, (previous, next) => {
  if (previous.onChange !== next.onChange) return false;
  if (!previous.fields || !next.fields) return previous.fields === next.fields;
  if (previous.fields.length !== next.fields.length) return false;
  return previous.fields.every((field, index) => field === next.fields[index]
    && Object.is(previous.values[field.key], next.values[field.key])
    && previous.errors?.[field.key] === next.errors?.[field.key]);
});
