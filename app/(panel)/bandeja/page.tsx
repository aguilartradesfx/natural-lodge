import type { Metadata } from 'next';
import { SinSeleccion } from '@/components/bandeja/Disposicion';

export const metadata: Metadata = { title: 'Bandeja' };

export default function BandejaPage() {
  return <SinSeleccion />;
}
