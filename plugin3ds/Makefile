#---------------------------------------------------------------------------------
.SUFFIXES:
#---------------------------------------------------------------------------------

ifeq ($(strip $(DEVKITARM)),)
$(error "Please set DEVKITARM in your environment. export DEVKITARM=<path to>devkitARM")
endif

export TOPDIR ?= $(CURDIR)
include $(DEVKITARM)/3ds_rules

CTRPFLIB	?=	$(DEVKITPRO)/libctrpf

TARGET		:= 	$(notdir $(CURDIR))
INCLUDES	:= 	Includes

SOURCES 	:= 	Sources

PSF 		:= 	$(notdir $(TOPDIR)).plgInfo

# Folder whose contents are packed into a RomFS image and embedded in the 3gx
# (passed to 3gxtool with -b). Leave empty, or point to a missing folder, to disable.
ROMFS_DIR	?=	romfs

#---------------------------------------------------------------------------------
# options for code generation
#---------------------------------------------------------------------------------
ARCH	:=	-march=armv6k -mtune=mpcore -mfloat-abi=hard -mtp=soft

CFLAGS	:=	-mword-relocations \
 			-ffunction-sections -fdata-sections -fno-strict-aliasing \
			$(ARCH) $(BUILD_FLAGS) $(G)

CFLAGS		+=	$(INCLUDE) -D__3DS__ $(DEFINES)

#-Wall -Wextra -Wdouble-promotion -Werror

CXXFLAGS	:= $(CFLAGS) -fno-rtti -fno-exceptions -std=gnu++11

ASFLAGS		:= $(ARCH) $(G)
LDFLAGS		:= -T $(TOPDIR)/3gx.ld $(ARCH) -Os -Wl,$(WL)--gc-sections,--section-start,.text=0x07000100 #-specs=3dsx.specs

LIBS 		:=  $(BUILD_LIBS) -lm
LIBDIRS		:= 	$(CTRPFLIB) $(CTRULIB) $(PORTLIBS)

#---------------------------------------------------------------------------------
# no real need to edit anything past this point unless you need to add additional
# rules for different file extensions
#---------------------------------------------------------------------------------
ifneq ($(BUILD),$(notdir $(CURDIR)))
#---------------------------------------------------------------------------------
export VPATH	:=	$(foreach dir,$(SOURCES),$(CURDIR)/$(dir)) \
					$(foreach dir,$(DATA),$(CURDIR)/$(dir))

export DEPSDIR	:=	$(CURDIR)/$(BUILD)

CFILES			:=	$(foreach dir,$(SOURCES),$(notdir $(wildcard $(dir)/*.c)))
CPPFILES		:=	$(foreach dir,$(SOURCES),$(notdir $(wildcard $(dir)/*.cpp)))
SFILES			:=	$(foreach dir,$(SOURCES),$(notdir $(wildcard $(dir)/*.s)))

export LD 		:= 	$(CXX)
export OFILES	:=	$(CPPFILES:.cpp=.o) $(CFILES:.c=.o) $(SFILES:.s=.o)

export INCLUDE	:=	$(foreach dir,$(INCLUDES),-I$(CURDIR)/$(dir)) \
					$(foreach dir,$(LIBDIRS),-I$(dir)/include) \
					-I$(CURDIR)/$(BUILD)

export LIBPATHS	:=	$(foreach dir,$(LIBDIRS),-L $(dir)/lib)

#---------------------------------------------------------------------------------
# RomFS: only enabled if ROMFS_DIR is set and the folder exists
#---------------------------------------------------------------------------------
ifneq ($(strip $(ROMFS_DIR)),)
ifneq ($(wildcard $(ROMFS_DIR)),)
ROMFS_DIR_ABS	:=	$(abspath $(ROMFS_DIR))
# Every file AND directory inside ROMFS_DIR: files catch content changes,
# directories catch files being added, removed or renamed.
ROMFS_DEPS		:=	$(shell find $(ROMFS_DIR_ABS))
export ROMFS	:=	$(CURDIR)/$(TARGET).romfs
endif
endif

.PHONY: $(BUILD) clean re relink all $(TARGET)-release.3gx $(TARGET)-debug.3gx

#---------------------------------------------------------------------------------
all: $(TARGET)-release.3gx $(TARGET)-debug.3gx

ifneq ($(ROMFS),)
$(ROMFS): $(ROMFS_DEPS)
	@echo building $(notdir $@) from $(ROMFS_DIR)
	@mkromfs3ds $(ROMFS_DIR_ABS) $@
endif

release:
	@[ -d $@ ] || mkdir -p $@

debug:
	@[ -d $@ ] || mkdir -p $@

$(TARGET)-release.3gx : release $(ROMFS)
	@$(MAKE) BUILD=release OUTPUT=$(CURDIR)/$@ BUILD_LIBS="-lctrpf -lctru" WL=--strip-discarded,--strip-debug, \
	BUILD_CFLAGS="-DNDEBUG=1 -O2 -fomit-frame-pointer" DEPSDIR=$(CURDIR)/release \
	--no-print-directory -C release	-f $(CURDIR)/Makefile

$(TARGET)-debug.3gx : debug $(ROMFS)
	@$(MAKE) BUILD=debug OUTPUT=$(CURDIR)/$@ BUILD_LIBS="-lctrpfd -lctrud" BUILD_CFLAGS="-DDEBUG=1 -Og" G=-g \
	DEPSDIR=$(CURDIR)/debug --no-print-directory -C debug -f $(CURDIR)/Makefile

#---------------------------------------------------------------------------------
clean:
	@echo clean ...
	@rm -fr release debug *.elf *.3gx *.romfs

re: clean all

relink:
	@rm -f *.elf *.3gx *.romfs
	@$(MAKE)

#---------------------------------------------------------------------------------

else

#---------------------------------------------------------------------------------
# main targets
#---------------------------------------------------------------------------------

DEPENDS	:=	$(OFILES:.o=.d)


$(OUTPUT) : $(basename $(OUTPUT)).elf $(ROMFS)
$(basename $(OUTPUT)).elf : $(OFILES)
#---------------------------------------------------------------------------------
# you need a rule like this for each extension you use as binary data
#---------------------------------------------------------------------------------
%.bin.o	:	%.bin
#---------------------------------------------------------------------------------
	@echo $(notdir $<)
	@$(bin2o)

#---------------------------------------------------------------------------------
%.3gx: %.elf
	@echo creating $(notdir $@)
	@3gxtool -s $(if $(ROMFS),-b $(ROMFS)) $< $(TOPDIR)/$(PSF) $@
# 3gxtool 1.4 writes the "0003" format, which released Luma3DS (13.5) refuses as "Outdated plugin loader".
# Without a built-in RomFS it only differs from "0002" in the header: the magic and the header size.
	$(if $(ROMFS),,@printf 2 | dd of=$@ bs=1 seek=7 conv=notrunc status=none && printf '\000\000' | dd of=$@ bs=1 seek=12 conv=notrunc status=none)
# The version's lowest byte is the series (app/source/main.c, versionOf): 1 since 1.6.0.
	@printf '\001' | dd of=$@ bs=1 seek=8 conv=notrunc status=none

-include $(DEPENDS)

#---------------------------------------------------------------------------------------
endif
#---------------------------------------------------------------------------------------