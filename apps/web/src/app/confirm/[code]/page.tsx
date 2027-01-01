'use client';

/** /confirm/{code}: the owner confirms what Lumio wrote down after a call (components/rollout/OwnerConfirm). */
import { useParams } from 'next/navigation';
import { OwnerConfirm } from '../../../components/rollout/OwnerConfirm';

export default function ConfirmPage() {
  const code = String((useParams() as Record<string, string | string[]>)?.code ?? '');
  return code ? <OwnerConfirm code={code} /> : null;
}
