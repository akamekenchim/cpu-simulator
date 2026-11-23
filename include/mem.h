#ifndef MEM_H
#define MEM_H

#include <stdint.h>
#include <stdbool.h>
#include "cpu.h"

typedef enum F { FAULT_NONE = 0, FAULT_MEM_OOB, FAULT_BAD_WIDTH } Fault;

typedef struct {
    bool    has_base, has_index;
    Reg     base, index;
    int     scale;      
    int64_t disp;       
} MemRef;

// bytes = 1/2/4/8. Lỗi -> không đổi bộ nhớ, không đổi *out.
Fault    mem_read (const Cpu *c, uint64_t addr, int bytes, uint64_t *out);
Fault    mem_write(Cpu *c, uint64_t addr, int bytes, uint64_t value);
uint64_t ea_calc  (const Cpu *c, const MemRef *m);   // AGU: không fault, không cờ

#endif