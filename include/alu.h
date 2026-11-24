#ifndef ALU_H
#define ALU_H

#include <stdint.h>
#include "cpu.h"

uint64_t alu_add(Cpu *c, uint64_t a, uint64_t b, int bits);
uint64_t alu_sub(Cpu *c, uint64_t a, uint64_t b, int bits);
void     alu_cmp(Cpu *c, uint64_t a, uint64_t b, int bits); 
uint64_t alu_imul(Cpu *c, uint64_t a, uint64_t b, int bits);  

#endif