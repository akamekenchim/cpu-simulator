#include "run.h"
#include "exec.h"

Fault cpu_step(Cpu *c, const Program *p) {
    if (c->halted) return FAULT_NONE;          

    if(c->rip >= p->count){
        return FAULT_BAD_RIP;
    }
    const Inst *in = (p->code + c->rip);

    uint64_t old_rip = c->rip;
    c->rip = c->rip + 1;

    Fault f = exec_inst(c, in);
    if (f != FAULT_NONE) {
        c->rip = old_rip;
    }
    return f;
}

Fault cpu_run(Cpu *c, const Program *p, uint64_t max_steps) {
    for (uint64_t i = 0; i < max_steps; i++) {
        if(c->halted == true){
            return FAULT_NONE;
        }
        Fault f = cpu_step(c, p);
        if(f != FAULT_NONE){
            return f;
        }
    }
    if(c->halted == true){
        return FAULT_NONE;
    }
    return FAULT_STEP_LIMIT;                  
}