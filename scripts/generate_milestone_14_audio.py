"""Generate the two coordinated deterministic Milestone 14 communication cues."""

from pathlib import Path
import math

from generate_milestone_12_audio import RATE, TAU, normalize, write_wav


ROOT = Path(__file__).resolve().parents[1]


def faction_communication(duration=0.42):
    """A restrained three-pulse handheld industrial carrier."""
    samples = []
    for index in range(round(duration * RATE)):
        time_value = index / RATE
        pulse_index = min(2, int(time_value / 0.14))
        local_time = time_value - pulse_index * 0.14
        envelope = min(1.0, local_time / 0.008) * math.exp(-18 * local_time)
        frequency = (410, 465, 520)[pulse_index]
        carrier = (
            math.sin(TAU * frequency * time_value)
            + 0.28 * math.sin(TAU * frequency * 2 * time_value + 0.3)
        )
        samples.append(envelope * carrier)
    return normalize(samples, 0.44)


def meridian_scan(duration=1.1):
    """A calm scientific sweep with a brief confirmed-return tail."""
    samples = []
    for index in range(round(duration * RATE)):
        time_value = index / RATE
        attack = min(1.0, time_value / 0.018)
        release = min(1.0, max(0.0, (duration - time_value) / 0.16))
        frequency_start = 310.0
        frequency_range = 620.0
        phase = TAU * (frequency_start * time_value +
                       0.5 * frequency_range * time_value * time_value / duration)
        sweep = math.sin(phase) + 0.22 * math.sin(1.5 * phase + 0.4)
        confirmation_time = max(0.0, time_value - 0.78)
        confirmation = 0.0 if time_value < 0.78 else (
            math.exp(-8 * confirmation_time) * math.sin(TAU * 760 * confirmation_time)
        )
        samples.append(attack * release * (0.72 * sweep + 0.34 * confirmation))
    return normalize(samples, 0.5)


def main():
    write_wav(ROOT / "audio/sfx/faction_communication.wav", faction_communication())
    write_wav(ROOT / "audio/sfx/meridian_scan.wav", meridian_scan())


if __name__ == "__main__":
    main()
