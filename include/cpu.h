#ifndef CPU_H
#define CPU_H

#include <stdint.h>
#include <stdbool.h>
#define MEM_SIZE (64 * 1024)
/**
 * volatile:     RAX, RCX, RDX, R8, R9, R10, R11, RDI 
 * non-volatile: RBX, R12, R13, R14, R15, RSP, RBP, RSI 
 */

typedef enum Reg { RAX, RCX, RDX, RBX, RSP, RBP, RSI, RDI,
           R8, R9, R10, R11, R12, R13, R14, R15, REG_COUNT } Reg;

typedef enum F { FAULT_NONE = 0, FAULT_MEM_OOB, FAULT_BAD_WIDTH, 
                FAULT_BAD_OPERAND, FAULT_BAD_OPCODE, FAULT_BAD_RIP, FAULT_STEP_LIMIT } Fault;

/**
 * zf: 0->1 when an operation gives exactly zero
 * sf: 0->1 when the result of an operation is negative
 * cf: 0->1 when an operation results in a carry bit (unsigned overflow)
 * of: 0->1 when an operation results in an overflow (signed)
 */
typedef struct {
    uint64_t reg[REG_COUNT];
    uint64_t rip;
    bool zf, sf, cf, of;
    bool halted;
    uint8_t mem[MEM_SIZE];
} Cpu;

void     cpu_init(Cpu *c);
uint64_t reg_read(const Cpu *c, enum Reg r, int bits);   
void     reg_write(Cpu *c, enum Reg r, int bits, uint64_t value);

#endif