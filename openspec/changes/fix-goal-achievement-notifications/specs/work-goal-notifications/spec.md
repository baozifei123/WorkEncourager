# Spec Delta

## Purpose

Ensures newly reached work-value goals produce a clear, visible notification in desktop-pet mode without being lost or repeated.

## ADDED Requirements

### Requirement: Notify when a goal is newly crossed
While tracking, the application SHALL announce a configured goal when today's earned amount crosses it, and SHALL announce each goal at most once per local day.

#### Scenario: Cross a goal while tracking
- **WHEN** today's earned amount rises from below a configured goal to at or above it while tracking
- **THEN** the application announces that goal using its configured name

#### Scenario: Start with an already-reached goal
- **WHEN** the application starts or begins tracking with today's amount already at or above a goal
- **THEN** the application does not replay that previously reached goal

#### Scenario: Cross several goals between updates
- **WHEN** one sampled update crosses more than one configured goal
- **THEN** the application announces only the highest newly reached goal for that update

#### Scenario: A goal was already announced today
- **WHEN** the same goal is crossed again after a temporary amount decrease
- **THEN** the application does not announce that goal a second time that local day

### Requirement: Show goal notifications in the visible interface
The application SHALL present a goal notification in the visible surface: in a desktop-pet speech bubble when the card is hidden and the pet is available, or in the card toast when the card is visible or the pet is unavailable.

#### Scenario: Card is hidden and the pet is available
- **WHEN** a goal is reached while the work card is hidden and the desktop pet is running
- **THEN** a readable bubble appears next to the pet with the goal name and celebration mark for at least five seconds

#### Scenario: Card is visible
- **WHEN** a goal is reached while the work card is visible
- **THEN** the goal message appears in the work card's visible toast area

#### Scenario: Desktop pet is unavailable
- **WHEN** a goal is reached and no desktop pet can display it
- **THEN** the work card shows the goal message when it is available

### Requirement: Do not lose queued goal messages
The application SHALL retain generated notifications until they have been presented and SHALL NOT replace a pending goal notification with a later ordinary reminder.

#### Scenario: An ordinary reminder arrives before a goal is presented
- **WHEN** a goal notification is pending and an ordinary reminder is generated
- **THEN** both notifications are presented one at a time without losing the goal message

#### Scenario: Several notifications are pending
- **WHEN** more than one notification is waiting for display
- **THEN** each is presented once in arrival order and does not visually overlap another notification
