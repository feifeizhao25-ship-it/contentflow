# ContentFlow (international iOS)

English mobile app for ContentFlow. It is a separate product from the domestic iOS app in ios-cn.

Navigation is Brief, Draft, Shelf, Signal, and Desk. The visual system uses the ink and mint palette from the international web app. It does not translate the China app’s tabs or indigo theme.

Voice input and read-aloud use the device. No voice vendor is selected in this app.

Build with Flutter. Pass `API_BASE_URL` as an HTTPS URL ending in `/api/v1`. Signing secrets stay in CI, not in this repository.

The production API is the Nest service under `runtime/api`. Older Nest samples under `基础设施/` are not the production entry.
