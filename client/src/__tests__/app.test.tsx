import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ScoreBreakdownCard } from '../components/ScoreBreakdownCard';
import { AppModeProvider } from '../context/AppModeContext';
import { LandingPage } from '../pages/LandingPage';
import type { MatchRecord } from '../types/api';

beforeEach(() => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(
      JSON.stringify({
        runtimeMode: 'local',
        dataSource: 'local_sandbox',
        storageKind: 'local_sandbox',
        geminiLive: false,
        firebaseClientConfigured: false,
        matchWeights: { visual: 0.35, description: 0.3, time: 0.15, location: 0.2 },
        firebaseWebConfig: null
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )
  );
});

describe('ReturnLoop AI Frontend Components', () => {
  it('renders LandingPage with 5 backend agents, 3 demo scenarios, and accessible CTAs', () => {
    render(
      <AppModeProvider>
        <MemoryRouter>
          <LandingPage />
        </MemoryRouter>
      </AppModeProvider>
    );

    expect(
      screen.getByRole('heading', { name: /Explainable item recovery, verified before handover/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Explore Interactive Demo/i })).toBeInTheDocument();
    expect(screen.getByText(/1\. IntakeAgent/i)).toBeInTheDocument();
    expect(screen.getByText(/5\. RecoveryAgent/i)).toBeInTheDocument();
    expect(screen.getByText(/Midnight Blue Sony WH-1000XM5 Headphones/i)).toBeInTheDocument();
  });

  it('renders ScoreBreakdownCard with explicit non-probability label, weights, traits, and mismatches', () => {
    const sampleMatch: MatchRecord = {
      id: 'match_1',
      lostItemId: 'l1',
      foundItemId: 'f1',
      lostUserId: 'u1',
      foundUserId: 'u2',
      status: 'candidate',
      compatibilityScore: 86,
      breakdown: {
        visual: 92,
        description: 80,
        time: 90,
        location: 78,
        weights: { visual: 0.35, description: 0.3, time: 0.15, location: 0.2 },
        weightedTotal: 86,
        isProbability: false,
        scoreLabel: 'Compatibility Score (0-100, not a probability of ownership)'
      },
      matchingTraits: ['Matching brand/label: Sony', 'Same campus zone: North Main Library'],
      mismatches: ['Minor wear note difference'],
      explanation: 'Strong visual and location zone alignment.',
      isDemo: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    render(
      <MemoryRouter>
        <ScoreBreakdownCard match={sampleMatch} />
      </MemoryRouter>
    );

    expect(screen.getByText(/Compatibility: 86\/100/i)).toBeInTheDocument();
    expect(screen.getByText(/not a probability of ownership/i)).toBeInTheDocument();
    expect(screen.getByText(/Visual Attributes/i)).toBeInTheDocument();
    expect(screen.getByText(/35% weight/i)).toBeInTheDocument();
    expect(screen.getByText(/Matching brand\/label: Sony/i)).toBeInTheDocument();
    expect(screen.getByText(/Minor wear note difference/i)).toBeInTheDocument();
  });
});

