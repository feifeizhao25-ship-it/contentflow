'use client';

import { RecordPage } from '@/components/workspace/RecordPage';
import { publishRows } from '@/lib/workspace-records';

export default function PublishingPage() {
  return (
    <RecordPage
      eyebrow="Publishing"
      title="Tasks waiting on a person, not an autopilot."
      lede="Nothing posts automatically. Copy the draft and publish it yourself. Each row is a publish task stored for this workspace."
      path="/api/v1/publish/tasks?pageSize=50"
      present={publishRows}
    />
  );
}
