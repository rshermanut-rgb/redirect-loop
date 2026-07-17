"""Generate restrained, deterministic Milestone 12 warning audio masters."""

from pathlib import Path
import math
import random
import struct
import wave


ROOT = Path(__file__).resolve().parents[1]
RATE = 22_050
TAU = math.tau


def clamp(value):
    return max(-1.0, min(1.0, value))


def normalize(samples, peak=0.72):
    maximum = max(abs(value) for value in samples) or 1.0
    scale = peak / maximum
    return [clamp(value * scale) for value in samples]


def write_wav(path, samples):
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as target:
        target.setnchannels(1)
        target.setsampwidth(2)
        target.setframerate(RATE)
        target.writeframes(b"".join(struct.pack("<h", round(clamp(value) * 32767)) for value in samples))
    print(f"wrote {path.relative_to(ROOT)}: {len(samples) / RATE:.2f}s")


def periodic_spectral_noise(duration, seed, low_hz, high_hz, components, amplitude):
    randomizer = random.Random(seed)
    count = round(duration * RATE)
    frequencies = []
    for _ in range(components):
        cycles = randomizer.randint(math.ceil(low_hz * duration), math.floor(high_hz * duration))
        frequencies.append((cycles / duration, randomizer.random() * TAU, randomizer.uniform(0.35, 1.0)))
    return [
        amplitude * sum(weight * math.sin(TAU * frequency * (index / RATE) + phase)
                        for frequency, phase, weight in frequencies) / components
        for index in range(count)
    ]


def periodic_distance(time_value, center, period):
    delta = abs(time_value - center) % period
    return min(delta, period - delta)


def factory_loop(duration=16.0):
    noise = periodic_spectral_noise(duration, 1201, 18, 180, 28, 0.5)
    samples = []
    for index, texture in enumerate(noise):
        time_value = index / RATE
        hum = 0.23 * math.sin(TAU * 55 * time_value) + 0.08 * math.sin(TAU * 110 * time_value + 0.4)
        motor = 0.06 * math.sin(TAU * 27.5 * time_value + 0.25 * math.sin(TAU * 0.25 * time_value))
        pulse = 0.0
        for center in (1.0, 5.0, 9.0, 13.0):
            distance = periodic_distance(time_value, center, duration)
            if distance < 0.12:
                envelope = math.exp(-32 * distance)
                pulse += 0.08 * envelope * math.sin(TAU * 176 * time_value)
        samples.append(hum + motor + texture + pulse)
    return normalize(samples, 0.42)


def anomaly_loop(duration=16.0):
    noise = periodic_spectral_noise(duration, 1202, 240, 1200, 24, 0.32)
    samples = []
    for index, texture in enumerate(noise):
        time_value = index / RATE
        breathe = 0.48 + 0.22 * math.sin(TAU * 0.125 * time_value - 0.5)
        signal = (
            0.12 * math.sin(TAU * 220 * time_value + 0.7) +
            0.07 * math.sin(TAU * 330 * time_value + 0.2 * math.sin(TAU * 0.25 * time_value)) +
            0.035 * math.sin(TAU * 660 * time_value)
        )
        samples.append(breathe * signal + texture)
    return normalize(samples, 0.36)


def sensor_ping(duration=0.65):
    count = round(duration * RATE)
    samples = []
    for index in range(count):
        time_value = index / RATE
        attack = min(1.0, time_value / 0.012)
        release = math.exp(-6.4 * time_value)
        tone = (
            math.sin(TAU * 740 * time_value) +
            0.38 * math.sin(TAU * 1110 * time_value + 0.2) +
            0.18 * math.sin(TAU * 1480 * time_value + 0.5)
        )
        samples.append(attack * release * tone)
    return normalize(samples, 0.58)


def warning_rumble(duration=4.0):
    noise = periodic_spectral_noise(duration, 1203, 8, 72, 32, 0.75)
    samples = []
    for index, texture in enumerate(noise):
        time_value = index / RATE
        wobble = 0.72 + 0.18 * math.sin(TAU * 0.5 * time_value)
        low = 0.36 * math.sin(TAU * 28 * time_value) + 0.19 * math.sin(TAU * 42 * time_value + 1.1)
        samples.append(wobble * (low + texture))
    return normalize(samples, 0.55)


def main():
    write_wav(ROOT / "audio/music/factory_day_loop.wav", factory_loop())
    write_wav(ROOT / "audio/music/anomaly_layer.wav", anomaly_loop())
    write_wav(ROOT / "audio/sfx/sensor_ping.wav", sensor_ping())
    write_wav(ROOT / "audio/sfx/warning_rumble.wav", warning_rumble())


if __name__ == "__main__":
    main()
