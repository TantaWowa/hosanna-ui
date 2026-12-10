# Folder Structure

## View Folder Structure

| Folder                | Description                          | Files                                      |
|-----------------------|--------------------------------------|--------------------------------------------|
| `core/`               | Core framework base classes          | `BaseView.ts`, `ViewStruct.ts`, `decorators.ts`, `view-api.ts` |
| `lib/`                | Common libraries and helpers         | (shared utilities)                         |
| `controls/`           | Reusable controls like TextInput, Button, etc. | `TextInput/` (TextInput.ts, TextInputState.ts, TextInput-generated-struct.ts), `Button/` (Button.ts, ButtonState.ts, Button-generated-struct.ts) |
| `groups/`             | Layout and positioning controls      | `Group.ts`, `GroupState.ts`, `Group-generated-struct.ts`, `HGroup.ts`, `VGroup.ts`, `Spacer.ts`, `SpacerState.ts`, `Spacer-generated-struct.ts` |
| `aggregate-views/`    | Composed views like navigation or tab controllers | (e.g., TabController, NavController, etc.) |
| `dialogs/`            | Modal and dialog views               | (e.g., AlertDialog, ConfirmationDialog, etc.) |
| `screens/`            | High-level screens                   | `HomeScreen.ts`, `HomeScreenState.ts`, `HomeScreen-generated-struct.ts` |