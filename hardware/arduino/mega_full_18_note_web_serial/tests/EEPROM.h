#pragma once

#include <array>
#include <cstdint>

struct FakeEEPROM {
  std::array<std::uint8_t, 4096> bytes;

  FakeEEPROM() { bytes.fill(0xff); }
  std::uint8_t read(int address) const { return bytes.at(address); }
  void update(int address, std::uint8_t value) { bytes.at(address) = value; }
};

inline FakeEEPROM EEPROM;
