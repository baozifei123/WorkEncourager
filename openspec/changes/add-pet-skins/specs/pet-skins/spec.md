# Spec Delta

## Purpose

Provides users with a local, selectable set of desktop-pet appearances while preserving existing custom imagery and consistent character poses.

## ADDED Requirements

### Requirement: Select and persist a pet skin
The application SHALL let the user select an available pet skin and SHALL preserve that selection locally across application restarts.

#### Scenario: Select a skin
- **WHEN** the user selects an available skin in the application
- **THEN** the desktop pet displays that skin and the selection is saved locally

#### Scenario: Restore a saved skin
- **WHEN** the application starts with a previously saved skin selection
- **THEN** the desktop pet uses that skin without requiring the user to select it again

#### Scenario: Unavailable skin selection
- **WHEN** a saved skin identifier is missing or cannot be loaded
- **THEN** the application falls back to the default whale skin without preventing startup

### Requirement: Keep skin poses visually consistent
The desktop pet SHALL use artwork belonging to the selected skin for each supported pose and SHALL NOT combine a missing pose with artwork from a different skin.

#### Scenario: Display a supported pose
- **WHEN** the pet changes to a pose supported by the selected skin
- **THEN** the pet displays the corresponding artwork from that skin

#### Scenario: A pose image is unavailable
- **WHEN** a selected skin lacks a requested pose image
- **THEN** the pet uses a safe fallback from the same skin or its idle image

### Requirement: Preserve the existing custom image
The application SHALL continue to support `custom-character.png` as a static custom appearance and SHALL preserve an existing custom-image setup until the user chooses another skin.

#### Scenario: Upgrade with an existing custom image
- **WHEN** the application starts with `custom-character.png` present and no newer skin selection
- **THEN** the pet continues to display the custom image as a static appearance

#### Scenario: Choose a built-in skin after using a custom image
- **WHEN** the user explicitly selects a built-in skin
- **THEN** the selected built-in skin is displayed without deleting or modifying `custom-character.png`
