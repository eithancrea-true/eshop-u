# eShop-U Temas (test program, see source/main.c). In WSL: ./build.sh
TARGET := eshopu-temas
include $(DEVKITARM)/3ds_rules
ARCH    := -march=armv6k -mtune=mpcore -mfloat-abi=hard -mtp=soft
CFLAGS  := -Wall -Wextra -O2 -mword-relocations -ffunction-sections -fdata-sections $(ARCH) -D__3DS__ \
           -I$(CTRULIB)/include -I../Includes $(DEFINES)

$(TARGET).3dsx: source/main.c source/svc_ex.s ../Includes/eshopu_config.h
	@mkdir -p build
	$(CC) $(CFLAGS) source/main.c source/svc_ex.s -specs=3dsx.specs -L$(CTRULIB)/lib -Wl,--gc-sections -lctru -lm -o build/$(TARGET).elf
	smdhtool --create "eShop-U Temas" "Prueba de la Tienda de Temas" "eShop-U" ../app/icon.png build/$(TARGET).smdh
	3dsxtool build/$(TARGET).elf $@ --smdh=build/$(TARGET).smdh
