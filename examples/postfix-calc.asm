;;; name: Postfix calculator
;;; desc: Adds, subtracts, multiplies and divides, in Reverse Polish notation.
;;; device: teletype
;;; memory: 4096
;
; Needs 4 KB: the Load menu installs it first. RUN, then type a sum on the
; Teletype with a space between each number and operator, and press Enter:
;
;   256 4 +        prints 260
;   2 3 4 * +      prints 14 (3 * 4, then + 2)
;   2 3 4 + *      prints 14 (3 + 4, then * 2)
;
; Each number is pushed on the 8080's own stack when a space follows it,
; and each operator pops two and works on them, so the machine's stack is the
; calculator's stack. Results are 16 bits and printed unsigned:
; 7 9 - prints 65534, which is -2 in two's complement.
;
; Written by GHC students Mason, Stephen, Giselle, Delanie, Waleed, Nathan
; and Dimitri.
; Source: https://codeberg.org/GHC_Students/stackpancake (GPL-2.0).
; Long comments are wrapped to fit the editor; the code is as they wrote it.

; GHC Postfix Calculator
; Inputs for operations go in BC and DE
; Outputs for operations go in HL

STATUS  EQU     00H     ; 88-SIO status
DATA    EQU     01H   
PLUS    EQU     2BH     ; hardcoded ascii values: plus sign
MIN     EQU     2DH     ; minus sign
TIME    EQU     2AH     ; multiplication sign
QUO     EQU     2FH	; division sign

; start and output instructions written by Mason, edited by Stephen, Giselle,
; Delanie, Waleeed, Nathan, and Dimitri
START:  
        LXI     SP, 04EFH       ; Keep the stack below the result at 04F0H
        LXI     H,  HELLO
        CALL    PROMP
        MVI     C, 0DH
        CALL    PUTCH

        MVI     C, 0AH
        CALL    PUTCH
REPEAT:
        LXI     H, INPUTMSG
        CALL    PROMP
        LXI     H, 05F0H
        SHLD    0200H
        LXI     H, 0000H
        LXI     D, 0000H
        LXI     B, 0000H
        JMP     FWAIT

;Input subroutiens
FWAIT:  
        IN      STATUS
        ANI     0001H
        JNZ     FWAIT
        IN      DATA
        OUT     DATA
        ANI     007FH
        CPI     0DH             ; This checks for return
        JZ      SHOW_RESULT     ; Jumps to output
        STA     LASTCH          ; remember the last non-return key
        CPI     30H             ; check if number
        JNC     INT
        CPI     0020H          ; Checks for space
        JZ      PUT             ; Pushes HL onto stack (input or result)
        JMP     USEOP           ;
INT:    
        LXI     B, 000AH
        SUI     30H  
        PUSH    PSW
        MOV     A, L
        ADD     H
        ANA     A
        JNZ     INTMULT
        POP     PSW
        MOV     L,A
        JMP     FWAIT
INTMULT:
        XCHG                    ; Swap DE with HL
        CALL    MULT            ; mult DE by 10
        POP     PSW             ; add next number to mult result in HL
        MOV     C, A             
        DAD     B
        JMP     FWAIT           ; return to input loop
USEOP:  
        POP     B               ; move numberes of off stack into BC and DE
        POP     D
        CPI     PLUS            ; checks accumlator for operation character
        CZ      ADDIT
        CPI     MIN
        CZ      SUBIT
        CPI     TIME
        CZ      MULT
        CPI     QUO
        CZ      DIVIT
        JMP     FWAIT           ;return to input loop
PUT:    
        PUSH    H               ; pushes number or operation result onto stack,
                                ; clears H
        LXI     H, 0000H
        JMP     FWAIT

; Subroutine that sets up output
SHOW_RESULT:
        LDA     LASTCH
        CPI     20H             ; did the line end with a space?
        JNZ     SHOWIT          ; no -> result is already in HL
        POP     H               ; yes -> it was pushed, pop it back
SHOWIT:
        CALL    PRINT16
        LXI     H, 0000H
        LXI     D, 0000H
        JMP     REPEAT          ; go to beginning

;Output prompt subroutines written by Delanie and Giselle
PROMP:
        MOV     A,M             ; load character into accumulator
        ORA     A               ; check for null...
        RZ                      ; if null, return to START func
        MOV     C,A             ; if not null, move char to register C
        CALL    PUTCH           ; go to print loop
        INX     H               ; go to next char in message (in memory)
        JMP     PROMP           ; loop this function (until the entire message
                                ; has been printed)

PUTCH:
        IN      STATUS          ; check status
        ANI     80H             ; check for return char 
        JNZ     PUTCH           ; loop (until return char is inputted)
        MOV     A,C             ; move char from reg C to A
        OUT     DATA            ; print char in A to the teletype
        RET                     ; return to PROMP
       
     
       
;Operations

;Addition and subtraction subroutine written by Delanie and Giselle
ADDIT:  
        XCHG     
        DAD     B          
        RET            

SUBIT:
        PUSH    B
        MOV     A, C            ; get the low byte of BC
        CMA                     ; flip its bits
        MOV     C, A            ; save the changed byte
        MOV     A, B            ; get the high byte of BC
        CMA                     ; flip its bits
        MOV     B, A            ; save the changed byte
        INX     B
SUBYN:
        XCHG
        DAD     B               ; add the negative of BC
        POP     B
        RET                     ; return the answer

;  Multiplication written by Nathan and Dimitri
MULT:   LXI     H, 0000H        ; clear product register
        MVI     A, 16           ; 16 bit positions to test
MLOOP:
        MOV     A, B            ; shift BC right by 1
        RAR
        MOV     B, A
        MOV     A, C
        RAR
        MOV     C, A
        JNC     MNO_ADD         ; skip addition if carry bit is 0
        DAD     D               ; HL = HL + DE
MNO_ADD:
        XRA     A               ; clear carry flag
        XCHG                    ; swaps DE with HL
        CALL    RHL             ; rotate HL left
        XCHG                    ; swap back
        XRA     A               ; clear carry flag
        MOV     A,C             ; see if BC has been fully rotated (B+C = 0)
        ADD     B
        ANA     A
        JNZ     MLOOP           ; repeat until 16 bits checked
        RET                     ; product is in HL

; Divsion, written by Stephen, works as Binary long division 
DIVIT:
        LXI     H, 0000H
        MVI     A, 10H
        PUSH    PSW
LDIV:   
        POP     PSW
        ORA     A
        PUSH    PSW
        JZ      ODIV
        POP     PSW
        DCR     A
        PUSH    PSW
        XCHG
        Call    RHL
        XCHG
        Call    RHL             ; shift remainder moast signifcant bit from
                                ; divdend into lsb of remainder
        MOV     A, H            ; check if reaminder is larger than divisor,
                                ; jump to begenning if not
        CMP     B       
        JC      LDIV
        JNZ     DIVRES
        MOV     A, L
        CMP     C
        JC      LDIV
DIVRES:
        PUSH    D               ; save shifted dividend value
        XCHG                    ; swaps DE with HL
        CALL    SUBIT           ; DE - BC = HL        (HL is current remainder
                                ; value)
        POP     D               ; bring back saved divdend value into DE
        INX     D               ; add msb->lsb for quotient
        JMP     LDIV            ; if the divisor is less than or equal to
                                ; quotient HLT ; if program is not done, reapeat
ODIV:   
        POP PSW
        XCHG
        RET                     ; replace with RET


; Subroutine for Mult and DIV
RHL:    
        MOV     A,  L           ;Shift MSB into remainder
        RAL
        MOV     L,  A 
        MOV     A,  H
        RAL
        MOV     H,  A
        RET

;Output Subroutines, writen by Waleed
; Input: HL = unsigned 16-bit number
; Prints decimal digits to teletype port 1.
PRINT16:
        MVI     A, 0DH          ; start the result on a new line
        OUT     0001H
        MVI     A, 0AH
        OUT     0001H

        MVI     D, 00H          ; leading-zero suppression flag

        LXI     B, 2710H        ; 10000
        CALL    OUT_PLACE
        LXI     B, 03E8H        ; 1000
        CALL    OUT_PLACE
        LXI     B, 0064H        ; 100
        CALL    OUT_PLACE
        LXI     B, 000AH        ; 10
        CALL    OUT_PLACE
        MVI     D, 01H          ; always print the ones digit
        LXI     B, 0001H        ; 1
        CALL    OUT_PLACE

        MVI     A, 0DH          ; carriage return and line feed
        OUT     0001H
        MVI     A, 0AH
        OUT     0001H
        RET

; Subtract BC from HL repeatedly to get one decimal digit.
OUT_PLACE:
        MVI     E, 00H
OP_LOOP:
        MOV     A, H
        CMP     B
        JC      OP_DONE
        JNZ     OP_SUB
        MOV     A, L
        CMP     C
        JC      OP_DONE
OP_SUB:
        MOV     A, L
        SUB     C
        MOV     L, A
        MOV     A, H
        SBB     B
        MOV     H, A
        INR     E
        JMP     OP_LOOP

OP_DONE:
        MOV     A, E
        ORA     A
        JNZ     OP_PRINT
        MOV     A, D
        ORA     A
        RZ
OP_PRINT:
        MVI     D, 01H
        MOV     A, E
        ADI     30H
        OUT     0001H
        RET

; Load Prompt Text
HELLO:
        DB 'The GHC Postfix Calculator', 0H

INPUTMSG:
        DB 'this is a robbery, give me your equation! ', 0H

; Last key typed before return (used to decide whether to pop the result)
; This is just a space in memory we'll read/write to. We could have instead 
; hardcoded an address - this just lets the assembler decide where that is
LASTCH:
        DB 0
