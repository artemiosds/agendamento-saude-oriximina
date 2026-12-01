import { ChevronDown, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface UserAccountMenuProps {
  name: string;
  accessLabel: string;
  profession?: string;
  council?: string;
  unitName: string;
  sector?: string;
  onLogout: () => void;
}

export default function UserAccountMenu({ name, accessLabel, profession, council, unitName, sector, onLogout }: UserAccountMenuProps) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const shortName = words.slice(0, 2).join(' ') || 'Usuário';
  const initials = words.slice(0, 2).map(word => word[0]).join('').toUpperCase() || 'U';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="ml-1 h-11 shrink-0 gap-2 rounded-lg px-1.5 sm:ml-2 sm:px-2"
          aria-label={`Menu do usuário: ${name || 'Usuário'}`}
          title={name || 'Menu do usuário'}
        >
          <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold text-primary">
            {initials}
          </span>
          <span className="hidden min-w-0 text-left sm:block">
            <span className="block max-w-[140px] truncate text-sm font-semibold leading-tight lg:max-w-[180px]">{shortName}</span>
            <span className="mt-0.5 block max-w-[140px] truncate text-xs font-normal leading-tight text-muted-foreground lg:max-w-[180px]">{unitName}</span>
          </span>
          <ChevronDown aria-hidden="true" className="hidden h-4 w-4 shrink-0 text-muted-foreground sm:block" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        collisionPadding={8}
        className="w-80 max-w-[calc(100vw-1rem)] max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto rounded-xl p-2 shadow-lg"
        aria-label="Conta do usuário"
      >
        <DropdownMenuLabel className="px-3 py-2 font-normal">
          <p className="break-words text-sm font-semibold text-foreground">{name || 'Usuário'}</p>
          <p className="mt-1 break-words text-xs text-muted-foreground">{accessLabel}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <dl className="space-y-2 px-3 py-2 text-sm">
          {profession && <div className="flex gap-1.5"><dt className="shrink-0 font-medium">Profissão:</dt><dd className="min-w-0 break-words">{profession}</dd></div>}
          {council && <div className="flex gap-1.5"><dt className="shrink-0 font-medium">Conselho:</dt><dd className="min-w-0 break-words">{council}</dd></div>}
          <div className="flex gap-1.5"><dt className="shrink-0 font-medium">Unidade:</dt><dd className="min-w-0 break-words">{unitName}</dd></div>
          {sector && sector !== unitName && <div className="flex gap-1.5"><dt className="shrink-0 font-medium">Setor:</dt><dd className="min-w-0 break-words">{sector}</dd></div>}
        </dl>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onLogout} className="min-h-11 cursor-pointer gap-2 rounded-lg px-3 text-destructive focus:bg-destructive/10 focus:text-destructive">
          <LogOut aria-hidden="true" className="h-4 w-4 shrink-0" />
          Sair do sistema
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
