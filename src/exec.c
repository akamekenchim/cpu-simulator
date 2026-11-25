#include "exec.h"
#include "alu.h"
#include "mem.h"

#define TRY(expr) do { Fault f_ = (expr); if (f_ != FAULT_NONE) return f_; } while (0)

static Fault read_opnd(const Cpu *c, const Operand *o, uint64_t *out) {
    switch (o->kind) {
    case OPND_REG:
        *out = reg_read(c, o->reg, o->bits);
        return FAULT_NONE;
    case OPND_IMM:
        *out = (uint64_t)o->imm;
        return FAULT_NONE;
    case OPND_MEM:
        return mem_read(c, ea_calc(c, &o->mem), o->bits/8, out);
    default:
        return FAULT_BAD_OPERAND;
    }
}

static Fault write_opnd(Cpu *c, const Operand *o, uint64_t value){
    switch (o->kind){
        case OPND_REG:
            reg_write(c, o->reg, o->bits, value);
            return FAULT_NONE;
        case OPND_MEM:
            return mem_write(c, ea_calc(c, &o->mem), o->bits/8, value);
        default:
            return FAULT_BAD_OPERAND;
    }
}

Fault exec_inst(Cpu *c, const Inst *in) {
    const Operand *d = &in->dst, *s = &in->src;
    uint64_t a, b, r;

    if(d->kind == OPND_MEM && s->kind == OPND_MEM){
        return FAULT_BAD_OPERAND;
    }

    switch (in->op) {
    case OP_MOV:
        TRY(read_opnd(c, s, &b));
        TRY(write_opnd(c, d, b));
        break;
    case OP_MOVZX:
        TRY(read_opnd(c, s, &b));
        TRY(write_opnd(c, d, b));
        break;
    case OP_LEA:
        if (s->kind != OPND_MEM) return FAULT_BAD_OPERAND;
        TRY(write_opnd(c, d, ea_calc(c, &s->mem)));
        break;
    case OP_ADD:
    case OP_SUB:
    case OP_CMP:
        TRY(read_opnd(c, d, &a));
        TRY(read_opnd(c, s, &b));
        if(in->op == OP_ADD){
            r = alu_add(c, a, b, d->bits);
            TRY(write_opnd(c, d, r));
        }
        if(in->op == OP_SUB){
            r = alu_sub(c, a, b, d->bits);
            TRY(write_opnd(c, d, r));
            
        }
        if(in->op == OP_CMP){
            alu_cmp(c, a, b, d->bits);
        }
        break;
    case OP_IMUL:
        if (d->kind != OPND_REG) return FAULT_BAD_OPERAND;   // dạng 2 toán hạng: dst luôn là reg
        TRY(read_opnd(c, d, &a));
        TRY(read_opnd(c, s, &b));
        r = alu_imul(c, a, b, d->bits);
        TRY(write_opnd(c, d, r));
        break;
    case OP_JMP:
        TRY(read_opnd(c, d, &a));
        c->rip = a;
        break;
    case OP_JCC:
        TRY(read_opnd(c, d, &a));
        bool jump_cond = cond_eval(c, in->cond);
        if(jump_cond){
            c->rip = a;
        }
        break;
    case OP_HLT:
        c->halted = true;
        break;
    default:
        return FAULT_BAD_OPCODE;
    }
    return FAULT_NONE;
}

bool cond_eval(Cpu *c, Cond cc){
    switch (cc){
        case CC_E:      return c->zf;
        case CC_NE:     return !c->zf;
        case CC_B:      return c->cf;
        case CC_AE:     return !c->cf;
        case CC_BE:     return c->cf || c->zf;
        case CC_A:      return !c->cf && !c->zf;
        case CC_L:      return (c->of != c->sf);
        case CC_GE:     return (c->of == c->sf);
        case CC_LE:     return (c->of != c->sf) || c->zf;
        case CC_G:      return (c->of == c->sf) && !c->zf;
        default:        return false;
    }
}