import { ApiKeySettings } from '@/components/developer/ApiKeySettings';
import { WebhookSettings } from '@/components/developer/WebhookSettings';

export default function DeveloperPage() {
  return (
    <>
      <ApiKeySettings />
      <WebhookSettings />
    </>
  );
}
