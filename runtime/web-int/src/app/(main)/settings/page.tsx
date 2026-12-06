'use client';

import { AccountControls } from '@/components/account/AccountControls';
import { PlanPanel } from '@/components/billing/PlanPanel';
import { RecordPage } from '@/components/workspace/RecordPage';
import { profileRows } from '@/lib/workspace-records';

export default function SettingsPage() {
  return (
    <>
      <RecordPage
        eyebrow="Account"
        title="The profile stored for the signed-in person."
        lede="Name, email, and role come from your account record. Plan, usage and renewal are in the plan section."
        path="/api/v1/users/me"
        present={profileRows}
      />
      <PlanPanel />
      <section className="card" data-testid="model-switches" style={{ marginTop: 18 }}>
        <h3>Model switches</h3>
        <p>The daily cost cap is off until an amount is configured. The international model provider is off, so no vendor is called.</p>
      </section>
      <AccountControls />
    </>
  );
}
