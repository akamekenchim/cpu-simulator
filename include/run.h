#ifndef RUN_H
#define RUN_H
#include "inst.h"

typedef struct {
    const Inst *code;
    uint64_t    count;
} Program;

Fault cpu_step(Cpu *c, const Program *p);                      
Fault cpu_run (Cpu *c, const Program *p, uint64_t max_steps);  
#endif