# eShop-U Config: companion app of the eShop-U 3DS plugin (libctru + citro2d). `make` builds
# eshopu-config.3dsx; build.sh sets up the devkitPro paths (WSL) and, with makerom + bannertool, also
# makes the .cia. The app carries the plugin (../plugin3ds-release.3gx, built first) in its RomFS so it
# can install it without a network.
TARGET   := eshopu-config
APP_NAME := eShop-U Config
APP_DESC := Sets up eShop-U: plugin, patches and server
APP_AUTH := eShop-U
APP_VERSION ?= 1.7.1
# The .cia's own version number. It only goes up, one more in each release: consoles refuse a lower or equal one.
# (Before 1.6.0 it was made from APP_VERSION, and the last one, 1.10.1, was 1185.)
APP_BUILD ?= 1198
include $(DEVKITARM)/3ds_rules

ARCH    := -march=armv6k -mtune=mpcore -mfloat-abi=hard -mtp=soft
CFLAGS  := -Wall -Wextra -O2 -mword-relocations -ffunction-sections -fdata-sections $(ARCH) -D__3DS__ \
           -I$(CTRULIB)/include -I../Includes -DAPP_VERSION=\"$(APP_VERSION)\" -DAPP_BUILD=$(APP_BUILD) $(DEFINES)
LDFLAGS := -specs=3dsx.specs $(ARCH) -L$(CTRULIB)/lib -Wl,--gc-sections
PLUGIN  := ../plugin3ds-release.3gx

all: $(TARGET).3dsx

romfs/gfx/sprites.t3x: gfx/sprites.t3s gfx/icon.png gfx/logo.png
	@mkdir -p romfs/gfx
	tex3ds -i $< -o $@

romfs/eshopu.3gx: $(PLUGIN)
	@mkdir -p romfs
	cp $< $@

# Badge Arcade's patch (../badge/build_patch.py)
romfs/badge.ips: ../badge/build/0004000000153500/code.ips
	@mkdir -p romfs
	cp $< $@

../badge/build/0004000000153500/code.ips: ../badge/build_patch.py ../badge/reclawed/usa-v1.3.1.toml ../badge/accounts-usa-v1.3.1.toml ../badge/plays-usa-v1.3.1.toml
	python3 ../badge/build_patch.py

# its sounds
romfs/sfx.bin: art/make_sfx.py
	@mkdir -p romfs
	python3 $< $@

# Nintendo Zone's page without a connection (../nzone/make_offline.py)
romfs/zone-offline.jpg: art/zone-offline.jpg
	@mkdir -p romfs
	cp $< $@

$(TARGET).elf: source/main.c source/plaza.h source/plazaview.h source/setup.h source/plazapics.h source/scroll.h source/sfx.h source/hometheme.c source/hometheme.h source/themeadd.c source/themeadd.h source/unpack.c source/unpack.h source/zonepatch.h source/zonefind.h source/miis.c source/miis.h source/patches.c source/patches.h source/svc_ex.s ../Includes/eshopu_config.h ../Includes/eshopu_notices.h ../Includes/eshopu_config_smdh.h
	$(CC) $(CFLAGS) source/main.c source/hometheme.c source/themeadd.c source/miis.c source/patches.c source/unpack.c source/svc_ex.s $(LDFLAGS) -lcitro2d -lcitro3d -lctru -lm -o $@

$(TARGET).smdh: icon.png Makefile
	smdhtool --create "$(APP_NAME)" "$(APP_DESC)" "$(APP_AUTH)" icon.png $@

# the program the special Miis used last, for this app and the plugin
../Includes/eshopu_config_smdh.h: $(TARGET).smdh
	python3 -c "d = open('$<', 'rb').read(); print('static const unsigned char eshopu_config_smdh[%d] = {' % len(d) + ','.join(map(str, d)) + '};')" > $@

$(TARGET).3dsx: $(TARGET).elf $(TARGET).smdh romfs/gfx/sprites.t3x romfs/eshopu.3gx romfs/badge.ips romfs/zone-offline.jpg romfs/sfx.bin
	3dsxtool $< $@ --smdh=$(TARGET).smdh --romfs=romfs

clean:
	rm -rf $(TARGET).elf $(TARGET).smdh $(TARGET).3dsx $(TARGET).cia romfs meta/banner.bnr meta/icon.icn

.PHONY: all clean
