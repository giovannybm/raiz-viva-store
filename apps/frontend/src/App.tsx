import { useState } from 'react';
import {
  CURRENCY,
  BASE_FEE_CENTS,
  SHIPPING_FEE_CENTS,
  FREE_SHIPPING_THRESHOLD_CENTS,
  type HealthResponseDto,
} from '@raiz-viva/shared';

function formatCop(cents: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: CURRENCY,
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

export function App() {
  const [health, setHealth] = useState<HealthResponseDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function checkApiHealth() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/v1/health');
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = (await response.json()) as HealthResponseDto;
      setHealth(data);
    } catch (err) {
      setHealth(null);
      setError(err instanceof Error ? err.message : 'Unable to reach API');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      style={{
        fontFamily: 'system-ui, -apple-system, sans-serif',
        maxWidth: '640px',
        margin: '3rem auto',
        padding: '1.5rem',
        lineHeight: 1.5,
      }}
    >
      <section
        style={{
          border: '1px solid #d4d4d8',
          borderRadius: '12px',
          padding: '1.5rem',
        }}
      >
        <h1 style={{ marginTop: 0 }}>Raíz Viva — Tienda Naturista</h1>
        <p style={{ color: '#52525b' }}>
          Walking Skeleton frontend shell (React 19 + Vite 8 +{' '}
          <code>@raiz-viva/shared</code> ESM).
        </p>

        <h2>Shared Pricing Constants ({CURRENCY})</h2>
        <ul>
          <li>Base processing fee: {formatCop(BASE_FEE_CENTS)}</li>
          <li>Eco-shipping fee: {formatCop(SHIPPING_FEE_CENTS)}</li>
          <li>
            Free shipping threshold: {formatCop(FREE_SHIPPING_THRESHOLD_CENTS)}
          </li>
        </ul>

        <div style={{ marginTop: '1.25rem' }}>
          <button
            type="button"
            onClick={() => void checkApiHealth()}
            disabled={loading}
            style={{
              padding: '0.5rem 1rem',
              borderRadius: '8px',
              border: '1px solid #18181b',
              backgroundColor: '#18181b',
              color: '#ffffff',
              cursor: loading ? 'wait' : 'pointer',
            }}
          >
            {loading ? 'Checking…' : 'Check API Health'}
          </button>
        </div>

        {health && (
          <pre
            style={{
              marginTop: '1rem',
              padding: '0.75rem',
              backgroundColor: '#f4f4f5',
              borderRadius: '8px',
              overflowX: 'auto',
            }}
          >
            {JSON.stringify(health, null, 2)}
          </pre>
        )}

        {error && (
          <p style={{ marginTop: '1rem', color: '#dc2626' }}>
            Health check failed: {error}
          </p>
        )}
      </section>
    </main>
  );
}
