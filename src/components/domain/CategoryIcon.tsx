import { type Category, pictureOf } from '@/domain';
import { cn } from 'cn';
import {
  ArmchairIcon,
  BabyIcon,
  BriefcaseIcon,
  BusIcon,
  CarIcon,
  CirclePlusIcon,
  CoffeeIcon,
  DumbbellIcon,
  FilmIcon,
  FuelIcon,
  GiftIcon,
  GraduationCapIcon,
  HammerIcon,
  HandCoinsIcon,
  HeartPulseIcon,
  HouseIcon,
  KeyRoundIcon,
  LandmarkIcon,
  type LucideIcon,
  PawPrintIcon,
  PiggyBankIcon,
  PlaneIcon,
  ReceiptIcon,
  ScissorsIcon,
  ShirtIcon,
  ShoppingBagIcon,
  ShoppingCartIcon,
  SmartphoneIcon,
  StoreIcon,
  TagIcon,
  UmbrellaIcon,
  UsersIcon,
  UtensilsIcon,
  WalletIcon,
  WrenchIcon,
  ZapIcon,
} from 'lucide-react';

const ICONS: Readonly<Record<string, LucideIcon>> = {
  ShoppingCart: ShoppingCartIcon,
  Utensils: UtensilsIcon,
  Coffee: CoffeeIcon,
  Car: CarIcon,
  Fuel: FuelIcon,
  House: HouseIcon,
  Zap: ZapIcon,
  Smartphone: SmartphoneIcon,
  HeartPulse: HeartPulseIcon,
  ShoppingBag: ShoppingBagIcon,
  Shirt: ShirtIcon,
  Film: FilmIcon,
  Plane: PlaneIcon,
  GraduationCap: GraduationCapIcon,
  Gift: GiftIcon,
  PawPrint: PawPrintIcon,
  Baby: BabyIcon,
  Wrench: WrenchIcon,
  Receipt: ReceiptIcon,
  Landmark: LandmarkIcon,
  PiggyBank: PiggyBankIcon,
  Wallet: WalletIcon,
  Briefcase: BriefcaseIcon,
  Hammer: HammerIcon,
  Scissors: ScissorsIcon,
  Bus: BusIcon,
  Dumbbell: DumbbellIcon,
  Umbrella: UmbrellaIcon,
  Armchair: ArmchairIcon,
  HandCoins: HandCoinsIcon,
  Store: StoreIcon,
  KeyRound: KeyRoundIcon,
  Users: UsersIcon,
  CirclePlus: CirclePlusIcon,
  Tag: TagIcon,
};

/** A Category's lucide icon by its stored name; a generic tag when none is stored or it is unknown. */
export function CategoryIcon({ name, className }: { name: string | null; className?: string }) {
  const Icon = name === null ? undefined : ICONS[name];
  return Icon ? <Icon className={className} /> : <TagIcon className={className} />;
}

type Pictured = Pick<Category, 'id' | 'emoji' | 'icon'>;

/** A Category's picture as decoration: its own, else that of the given `parent`, else the tag. */
export function CategoryPictureMark({
  category,
  parent,
  className,
}: {
  category: Pictured;
  parent?: Pictured | null;
  className?: string;
}) {
  const picture = pictureOf(category) ?? (parent ? pictureOf(parent) : null);
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-5 shrink-0 items-center justify-center',
        picture?.kind !== 'emoji' && 'text-muted-foreground',
        className,
      )}
    >
      {picture?.kind === 'emoji' ? (
        picture.text
      ) : (
        <CategoryIcon name={picture?.name ?? null} className="size-4" />
      )}
    </span>
  );
}
