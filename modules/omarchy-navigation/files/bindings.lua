-- Vim-style window navigation. The arrow-key versions keep working too.
-- Same letters inside herdr (~/.config/herdr/config.toml):
--   ALT + H/L          previous/next tab
--   ALT + J/K          next/previous workspace
--   ALT + SHIFT + HJKL focus split
o.bind("SUPER + H", "Focus on left window", hl.dsp.focus({ direction = "l" }))
o.rebind("SUPER + J", "Focus on below window", hl.dsp.focus({ direction = "d" })) -- was: toggle window split
o.rebind("SUPER + K", "Focus on above window", hl.dsp.focus({ direction = "u" })) -- was: keybindings menu
o.rebind("SUPER + L", "Focus on right window", hl.dsp.focus({ direction = "r" })) -- was: cycle workspace layout

o.bind("SUPER + SHIFT + H", "Swap window to the left", hl.dsp.window.swap({ direction = "l" }))
o.bind("SUPER + SHIFT + J", "Swap window down", hl.dsp.window.swap({ direction = "d" }))
o.bind("SUPER + SHIFT + K", "Swap window up", hl.dsp.window.swap({ direction = "u" }))
o.bind("SUPER + SHIFT + L", "Swap window to the right", hl.dsp.window.swap({ direction = "r" }))

-- The defaults displaced above, on the same letter.
o.bind("SUPER + CTRL + SHIFT + J", "Toggle window split", hl.dsp.layout("togglesplit"))
o.bind("SUPER + CTRL + SHIFT + K", "Keybindings", { menu = "learn.keybindings" })
o.bind("SUPER + CTRL + SHIFT + L", "Cycle workspace layout", "omarchy-hyprland-workspace-layout-toggle")
