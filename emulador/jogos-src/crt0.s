; Inicialização do NES, interrupção de vídeo e leitura do controle.
.export _exit, __STARTUP__ : absolute = 1
.export _oam, _vq, _vqn, _scroll_y, _mask, _frame_wait, _pad_read
.import _main, copydata, zerobss
.importzp sp

.segment "HEADER"
  .byte "NES", $1A, 2, 1, 1, 0      ; 32 KB PRG, 8 KB CHR, mapper 0, espelhamento vertical

.segment "ZEROPAGE"
_vqn:      .res 1                    ; itens na fila de vídeo (máx. 40)
_scroll_y: .res 1
_mask:     .res 1
ready:     .res 1
padv:      .res 1

.segment "OAM"
_oam:      .res 256

.segment "BSS"
_vq:       .res 120                  ; trios: endereço alto, baixo, valor

.segment "STARTUP"
reset:
  sei
  cld
  ldx #$40
  stx $4017
  ldx #$FF
  txs
  inx
  stx $2000
  stx $2001
  stx $4010
  bit $2002
:  bit $2002
  bpl :-
  txa
:  sta $00,x
  sta $0100,x
  sta $0300,x
  sta $0400,x
  sta $0500,x
  sta $0600,x
  sta $0700,x
  inx
  bne :-
  lda #$FF
:  sta $0200,x
  inx
  bne :-
:  bit $2002
  bpl :-
  jsr copydata
  lda #<$0800
  sta sp
  lda #>$0800
  sta sp+1
  lda #$0F
  sta $4015
  lda #$80
  sta $2000
  jsr _main
_exit: jmp _exit

nmi:
  pha
  txa
  pha
  tya
  pha
  lda ready
  beq @out
  lda #0
  sta $2003
  lda #2
  sta $4014
  ldx #0
  ldy _vqn
  beq @scroll
@copy:
  lda _vq,x
  sta $2006
  lda _vq+1,x
  sta $2006
  lda _vq+2,x
  sta $2007
  inx
  inx
  inx
  dey
  bne @copy
@scroll:
  sty _vqn
  sty ready
  bit $2002
  lda #$80
  sta $2000
  lda #0
  sta $2005
  lda _scroll_y
  sta $2005
  lda _mask
  sta $2001
@out:
  pla
  tay
  pla
  tax
  pla
irq:
  rti

.segment "CODE"
; Espera o próximo quadro e envia sprites, fila de vídeo e rolagem
_frame_wait:
  lda #1
  sta ready
:  lda ready
  bne :-
  rts

; Bits: A=80 B=40 select=20 start=10 cima=08 baixo=04 esq=02 dir=01
_pad_read:
  lda #1
  sta $4016
  sta padv
  lsr a
  sta $4016
:  lda $4016
  lsr a
  rol padv
  bcc :-
  lda padv
  ldx #0
  rts

.segment "VECTORS"
  .word nmi, reset, irq

.segment "CHARS"
  .incbin "build/tiles.chr"
