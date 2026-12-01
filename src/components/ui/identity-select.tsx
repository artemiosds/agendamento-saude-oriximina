import { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { professionalCommandFilter } from '@/lib/professionalPresentation';
import { cn } from '@/lib/utils';

export interface IdentitySelectOption {
  value: string;
  label: string;
  description?: string;
  keywords?: string[];
}
export interface IdentitySelectProps {
  options: readonly IdentitySelectOption[];
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  id?: string;
}
export default function IdentitySelect({ options, value, onValueChange, placeholder = 'Selecione', searchPlaceholder = 'Buscar…', disabled, id }: IdentitySelectProps) {
  const [open, setOpen] = useState(false);
  const selected = options.find(option => option.value === value);
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <Button type="button" id={id} variant="outline" role="combobox" aria-expanded={open} disabled={disabled}
        aria-label={selected ? [selected.label, selected.description].filter(Boolean).join(' · ') : placeholder}
        className="h-auto min-h-10 w-full justify-between gap-2 px-3 py-2 text-left font-normal">
        <span className="flex min-w-0 flex-1 flex-col whitespace-normal text-left [overflow-wrap:anywhere]">
          <span className={cn('block', selected && 'font-medium')}>{selected?.label || placeholder}</span>
          {selected?.description && <span className="block text-xs text-muted-foreground">{selected.description}</span>}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
      </Button>
    </PopoverTrigger>
    <PopoverContent align="start" collisionPadding={8}
      className="w-[var(--radix-popover-trigger-width)] min-w-[min(30rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] p-0">
      <Command filter={professionalCommandFilter}>
        <CommandInput placeholder={searchPlaceholder} />
        <CommandList className="max-h-[min(22rem,50vh)]">
          <CommandEmpty>Nenhuma opção encontrada.</CommandEmpty>
          {options.map(option => <CommandItem key={option.value} value={option.value}
            keywords={[option.label, option.description || '', ...(option.keywords || [])]}
            className="items-start justify-between gap-2 py-2.5"
            onSelect={() => { setOpen(false); onValueChange(option.value); }}>
            <span className="flex min-w-0 flex-1 flex-col whitespace-normal text-left [overflow-wrap:anywhere]">
              <span className="block font-medium">{option.label}</span>
              {option.description && <span className="block text-xs text-muted-foreground">{option.description}</span>}
            </span>
            {option.value === value && <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-label="Selecionado" />}
          </CommandItem>)}
        </CommandList>
      </Command>
    </PopoverContent>
  </Popover>;
}
