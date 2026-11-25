#ifndef EXEC_H
#define EXEC_H

#include "inst.h"
Fault exec_inst(Cpu *c, const Inst *in);
bool cond_eval(Cpu *c, Cond cc);

#endif