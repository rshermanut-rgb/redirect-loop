"""Generate the four deterministic Milestone 13 finale audio masters."""

from pathlib import Path
import math
import random

from generate_milestone_12_audio import (
    RATE,
    TAU,
    normalize,
    periodic_distance,
    periodic_spectral_noise,
    write_wav,
)


ROOT = Path(__file__).resolve().parents[1]


def asteroid_approach_loop(duration=4.0):
    """A restrained seamless low-air pressure loop, layered over Milestone 12 warnings."""
    texture = periodic_spectral_noise(duration, 1301, 9, 88, 36, 0.72)
    samples = []
    for index, noise in enumerate(texture):
        time_value = index / RATE
        breathe = 0.7 + 0.16 * math.sin(TAU * 0.25 * time_value)
        drone = (
            0.31 * math.sin(TAU * 26 * time_value)
            + 0.17 * math.sin(TAU * 39 * time_value + 0.8)
            + 0.07 * math.sin(TAU * 78 * time_value + 0.25)
        )
        samples.append(breathe * (drone + noise))
    return normalize(samples, 0.42)


def finale_escalation_loop(duration=2.0):
    """A seamless mechanical pressure pulse for the final pre-impact seconds."""
    texture = periodic_spectral_noise(duration, 1302, 42, 360, 28, 0.4)
    samples = []
    for index, noise in enumerate(texture):
        time_value = index / RATE
        distance = periodic_distance(time_value, 0.12, 0.5)
        pulse = math.exp(-18 * distance) if distance < 0.16 else 0.0
        carrier = (
            0.28 * math.sin(TAU * 82 * time_value)
            + 0.13 * math.sin(TAU * 164 * time_value + 0.4)
        )
        samples.append((0.34 + 0.66 * pulse) * carrier + 0.46 * noise)
    return normalize(samples, 0.48)


def impact(duration=2.8):
    """One deterministic broad shock with a short debris tail and no clipping."""
    randomizer = random.Random(1303)
    count = round(duration * RATE)
    samples = []
    low_noise = 0.0
    for index in range(count):
        time_value = index / RATE
        low_noise = 0.93 * low_noise + 0.07 * randomizer.uniform(-1.0, 1.0)
        attack = min(1.0, time_value / 0.012)
        body = math.exp(-1.55 * time_value)
        phase = TAU * (68 * time_value - 8.2 * time_value * time_value)
        shock = 0.7 * math.sin(phase) + 0.32 * math.sin(0.54 * phase + 0.3)
        debris = 0.0
        if time_value > 0.075:
            debris = randomizer.uniform(-1.0, 1.0) * math.exp(-2.2 * (time_value - 0.075))
        samples.append(attack * body * (shock + 1.3 * low_noise) + 0.22 * debris)
    return normalize(samples, 0.82)


def terminal_signal_loss(duration=1.2):
    """A brief failing Directorate carrier that resolves into authored silence."""
    randomizer = random.Random(1304)
    count = round(duration * RATE)
    samples = []
    for index in range(count):
        time_value = index / RATE
        if time_value >= 1.02:
            samples.append(0.0)
            continue
        gate_index = math.floor(time_value * 18)
        gate = 1.0 if gate_index not in {5, 8, 9, 13, 16} else 0.08
        envelope = min(1.0, time_value / 0.008) * math.exp(-1.25 * time_value)
        phase = TAU * (920 * time_value - 255 * time_value * time_value)
        carrier = math.sin(phase) + 0.22 * math.sin(1.5 * phase + 0.6)
        grit = 0.16 * randomizer.uniform(-1.0, 1.0)
        samples.append(gate * envelope * (carrier + grit))
    return normalize(samples, 0.56)


def main():
    write_wav(ROOT / "audio/music/asteroid_approach.wav", asteroid_approach_loop())
    write_wav(ROOT / "audio/music/finale_escalation.wav", finale_escalation_loop())
    write_wav(ROOT / "audio/sfx/impact.wav", impact())
    write_wav(ROOT / "audio/sfx/terminal_signal_loss.wav", terminal_signal_loss())


if __name__ == "__main__":
    main()
