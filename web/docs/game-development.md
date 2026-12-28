# Game development in .werkkzeug3-web

**Should the entire level fit inside one room?** A small arena can use one box. For a building, use several boxes that follow the spaces where the player can walk. A long hall can use one box, an L-shaped hall can use two, and a circular staircase can use dozens. The number of boxes depends on the shape of the route.

To follow along, [start the editor](tutorial.md#1-start-the-editor), choose **New → Passage**, select **Spawn 01** and press **Play**. Hold **W**. The orange shutter rises as you approach. Beyond it you pass a checkpoint. Step onto the green pad to finish. Press **Stop** and turn on **Volumes**.

![Passage with the Door page open. The yellow box in front of the orange shutter is the Approach zone. Its Enter action enables switch 10.](images/passage.png)

## 1. What makes a room?

Imagine a gallery with a stone column in the middle. Four different questions determine how you build it.

| Question | How the editor represents the answer |
| --- | --- |
| What does the player see? | Meshes for the floor, walls and column, with surfaces and lights. |
| Where can the player walk? | A box covering the air inside the gallery and a solid obstacle around the column. |
| What happens when the player approaches the exit? | An invisible zone near the door changes a switch. |
| Which parts of the building can the player see through the doorway? | A portal connects the gallery to the next sector. |

A **collision volume** is an invisible shape that the game uses to decide whether a position is allowed. You can model a fluted column with thousands of triangles and use a single cylinder for its collision. A player walking past it will usually feel the width of the column, not the grooves.

**Volumes** draws the bounding boxes used to inspect the level. Cyan marks walkable space, red marks obstacles, yellow marks event zones and violet marks linked portals. On a curved or sloping section, each outline encloses a cell. The actual faces of that cell can be angled. The outlines also show through walls.

### How the original project uses these ideas

Open the supplied `kkrieger3383.k` and find the page `r1.gangs.upt.stone`. Search for `#13747`. This **CollCube** describes a box 16 units wide, 8 high and 16 deep. The starting corridor reuses it. Here are the resulting bounds in world coordinates, after placement.

| Section | X | Y | Z |
| --- | --- | --- | --- |
| Starting stretch | −8 to 8 | 0 to 8 | −24 to −8 |
| Next stretch | −8 to 8 | 0 to 8 | −8 to 8 |
| Narrow passage | −6 to 6 | 0 to 8 | 8 to 24 |

The first two boxes touch at Z = −8. At Z = 8 the opening narrows. A single box surrounding all three would let you walk beside the narrow passage unless you added obstructions. This is why the shape of **empty space** is a useful starting point.

The project also contains **Portal** #14058 between `sc.ro02` and `sc.ro03`. The portal controls visibility. Movement across the boundary comes from the walkable boxes. The original engine [connects collision cells](../../werkkzeug3_kkrieger/kkriegergame.cpp#L684) and [traverses portals](../../werkkzeug3_kkrieger/engine.cpp#L3090) separately.

## 2. Build a reusable section

Return to **New → Passage**. The four pages answer different questions.

| Page | What to inspect |
| --- | --- |
| **Architecture** | What goes into one hall? |
| **Level** | Where do the two copies go? Where does the player start and finish? |
| **Materials** | Which named materials do the meshes use? |
| **Door** | What blocks the passage and what makes it move? |

Click a block to edit it. Double-click to isolate its output. **Output** restores the level. To make a stack, place each input immediately above its consumer. Drag the lower block’s right edge to span multiple inputs. A blank row separates independent branches. Use **Add operator** to choose a type. Names such as *Deck* are editable labels.

### Architecture page

The hall is centered at the origin. X runs across it, Y points up and Z runs along it. The floor surface is at Y = 0. The hall extends six units in either direction along Z.

```text
                     [Side cube]
          [Deck cube][Side     ][Ceiling cube]
[Walkable][Deck     ][Walls    ][Ceiling     ][Lamp]
[                 Combine                          ]
[                   Hall                           ]
```

Each column ends on the same row above **Combine**. To build this page from scratch, choose **New → Blank**, then **+ Page** and name it Architecture. Create these branches side by side.

1. **Walkable** is **MESH / CollCube**, Mode 0. Set Min X and Max X to −4 and 4, Y to 0 and 4, Z to −6 and 6. This describes the interior.
2. **Deck cube** is **MESH / Cube**. Set Scale X/Y/Z to `8, 0.2, 12` and Translate Y to `-0.1`. The cube extends half its thickness above its center. Its top now meets the bottom of Walkable. Add **MESH / MatLink** below it and name it Deck. On a separate page create **Material** and name it Deck material. Set Color 1 RGB or link a [bitmap](tutorial.md#textures) in Texture 1. Select Deck and choose Deck material in the Material menu.
3. **Side cube** has scale `0.2, 4, 12` and translation `-4, 2, 0`. Add MatLink, then **SCENE / Multiply** with Count 2 and Translate X 8. This places the second wall at X = 4. The limits of Walkable already stop the player at these walls.
4. **Ceiling cube** has scale `8, 0.2, 12` and Translate Y 4.1. Add MatLink. Leave both ends of the hall open so another section can join it.
5. **Lamp** is **SCENE / Light**. Set translation to `0, 3, 0`, Amplify 1 and Range 10. A luminous surface can mark a light fixture. Light illuminates the surroundings.
6. Span all five branches with **SCENE / Add**. Place **Store** immediately below it and name it Hall. A Store defines a reusable result. Preview the Store to inspect the part in isolation. The project output shows its placed copies.

The geometry, walkable space and lamp now share one local coordinate system. Moving a copy moves all three together.

### Level page

Use the first page of a blank project or the Level page in Passage. Place **Load**, choose **Architecture / Hall** in its Store menu, and put **Sector** below it. Name that sector South. In a second column place another Load of Hall, **SCENE / Transform** with Translate Z 12, then **Sector** named North.

```text
[Load Hall]    [Load Hall]
[South    ]    [Transform]    Z +12
               [North    ]
```

South spans Z = −6 to 6. North spans Z = 6 to 18. Change the tint of Deck on Architecture and both floors change. Change the Transform on Level and only the second hall moves. Press **G** on a Load to visit its Store.

**Experiment.** Move North to Z = 14. The two halls now have a two-unit gap. Try walking across it. Restore 12 before continuing. The web player checks which volumes cover each proposed position. A doorway needs a continuous floor and enough headroom. Face contact works for these aligned boxes.

The example caps the two outside ends with cubes of size `8, 4, 0.2` centered at `0, 2, -6` and `0, 2, 18`. The internal doorway belongs on the Level or Door page because it occurs only once.

## 3. Put a player in the level

Add **SCENE / Respawn** at `0, 1.7, -4`, Zone 1, Direction 0. The position is at eye height. Direction is measured in turns. Zero looks along positive Z and 0.5 looks back. Choose **Output → Play**. Use WASD, the arrow keys or mouse, Space to jump and Left Shift to run.

Walk the route while it is still empty. If you cannot move, compare the spawn with the cyan boxes. If you can walk through a visible prop, decide whether it needs a collision shape.

| Operator | When to use it |
| --- | --- |
| **CollCube**, Mode 0 (add) | Define a room, corridor or other traversable volume. |
| **CollCube**, Mode 1 (subtract) | Block part of a room. Give a detailed object a simple collision shape by setting the six bounds yourself. |
| **AutoColl**, Mode 1 | Compute an obstacle from the bounding box of the input mesh. Enlarge expands it. Apply it to each post before combining them, or one box will fill the doorway. |
| **CollCube**, Mode 2 (zone) | Detect an event within a region. The player can pass through it. |
| **CollCube**, Mode 17 | Make a cylindrical solid. The tessellation fields control radial divisions, height divisions and angular segments. Start with 1, 1, 8. |

For a curved corridor, combine its walkable box and visible floor with **Add** before applying **Bend 2**. Subdivide both along the bend axis first. The mesh needs vertices to bend and the collision volume needs multiple cells to follow the curve. Inspect the result with Volumes.

## 4. Build the door

A door has three parts. The **shutter** moves. The **zone** senses the player. A **switch** carries a small integer between them. The zone and shutter can occupy separate stacks on different pages. They communicate by switch number.

### Make the opening

The boundary between the halls is Z = 6. Two posts leave a three-unit opening in the middle.

1. Build a Cube of size `2.5, 4, 0.4` centered at `-2.75, 2, 6`. Add MatLink, then AutoColl Mode 1.
2. Put **SCENE / Multiply** below AutoColl. Count 2 and Translate X 5.5 place the second post on the opposite side. Both copies block movement.
3. Add a separate lintel of size `3, 1, 0.4` centered at `0, 3.5, 6`.

### Make the shutter move

Stack **Cube → MatLink → AutoColl → SCENE / Transform → Delay**.

1. Use a cube of size `3, 3, 0.3` centered at `0, 1.5, 6`. Link an orange Material and set AutoColl Mode 1.
2. On Transform select **Translate Y** under Animation. Click **Add expression**, choose Time, set **Multiply by** to 3 and keep **Linear**. Click **Apply**.
3. On Delay use Input 0, Switch 10, On-Time 1 and Off-Time 1. The default input flags read a switch and write the resulting envelope into the Time variable.

The Transform above Delay sees a local clock. While the door opens, Time rises from 0 to 1. The expression multiplies that number by 3, so the shutter rises three units. When the switch turns off, Time falls back to 0. Changing On-Time changes the speed. Changing the multiplier changes the distance. Putting AutoColl above Transform makes the obstacle move with the shutter.

### Tell the door when to open

Create a separate **CollCube**, Mode 2. Scroll down in Parameters after setting the mode.

| Field | Setting | Meaning |
| --- | --- | --- |
| X, Y, Z bounds | −2 to 2, 0 to 3, 2 to 5.8 | The player enters this area before reaching the shutter. |
| When | Enter | Fire once on crossing into the area. |
| Action | Enable switch | Write 1 and leave it set. |
| Condition Switch | 0 | Switch 0 starts enabled. |
| Output Switch | 10 | Delay reads this number. |

Try **Use** instead of Enter. Walk into the yellow box and press **E**. For an automatic door that closes behind you, extend the zone through the opening to Z = 10 and use **Inside** with **Set switch**. Set switch continuously writes the active state, including zero when the player leaves. Enable switch latches the door open.

## 5. Control what can be seen

The two halls already connect physically. A **Sector** labels a section for rendering. A **Portal** describes a window through which the next section can be seen. One sector may contain several walkable boxes.

On Level add a separate **SCENE / Portal**. Select South and North as Sector A and B. Set X to −1.5 through 1.5, Y to 0 through 3, and Z to 5.8 through 6.2. These are the bounds of the opening. For an always-open passage use Cost 1 and Door 1. For the shutter, add a linear expression to **Door** with Time multiplied by 1. Put a Delay immediately below Portal with the same settings as Door delay. Both animations now follow switch 10.

During play the renderer starts in the sector containing the player. It projects each open portal into the camera view. Through several doorways, the projected openings must overlap. The renderer follows paths whose accumulated cost stays below 256. Door below 0.02 closes a portal.

The web editor shows all sections while editing. During play this optimization applies to static geometry in linked sectors of web projects. Independent objects, moving actors and lights are handled separately. A portal cannot block the player. A closed shutter still needs its solid box.

## 6. Give the route a purpose

### Checkpoints and an exit

Add a second **Respawn** at `0, 1.7, 9` with Zone 2. Make a Mode 2 CollCube across the hall from Z = 8 to 10. Choose **Enter → Checkpoint**, Value 2. Checkpoints advance to higher spawn numbers. In a web level with multiple spawns, death returns the player to the active checkpoint.

For the exit, put a green floor pad at Z = 15. The example uses a Cube of size `3, 0.06, 2` centered at `0, 0.03, 15`. Link an unlit green Material using MatLink. Add a **separate** zone at X = −1.5 to 1.5, Y = 0 to 3, Z = 14 to 16. Set **Enter → Enable switch** and Output Switch 11. Add **State**. Set Switch 1, Value 4, Condition 0, Cond. Switch 11 and Cond. Value 1. When the zone sets switch 11, State writes 4 to switch 1. This is the level-complete signal used by the player.

For a locked exit, set its Condition Switch to a switch enabled by an earlier objective. Use Inside if the player might already be standing on the pad when the objective completes.

### Items and opponents

Open **New → Game**. Follow the **Item Event** link on Beacon 1. The event supplies the model that appears at the bottom center of the zone. Several zones share the same model. Each zone has its own position, collection state and output switch.

To create one, put **Event** below a mesh or transformed scene and name it. Set a separate **CollCube** to Mode 2. Select the named Event in **Item Event**. **Collect Event** optionally references a second Event to play when the item is taken. Its duration controls how long the effect appears. The **When** field determines whether and when the item returns.

| Goal | Recipe |
| --- | --- |
| Collect every beacon | Use Collect once → Enable switch on four zones with outputs 16–19. Put State (Switch 1, Value 4, Condition 0, Cond. Switch 0, Cond. Value 1) above four successive **If** blocks. Each checks one switch for Value 1. State runs only when every test passes. |
| Restore health | Make a Mode 2 zone. Use **Collect 30s → Add value**, Value 25, Output Switch 0. For this action the output number selects a value slot. Slot 0 is health, 1 is armor. Select an Item Event to display it at the bottom center and hide it during cooldown. |
| Add an opponent | Stack **Sphere → MatLink → Monster**. Set Pos X/Y/Z inside the room, Speed 2, Notice-Radius 12 and Life 40. **New → Game** contains a working example named Hunter. |
| Start an encounter | Set Monster’s Spawn Switch to 12. Add an Enter zone that enables switch 12. A second trigger can use the same switch. |
| Open a door after an encounter | Set Kill Switch to 13 on each opponent. Each defeat increments it. Use **SetIf** with Switch 13, Value equal to the number of opponents, Compare 4 and Output Switch 10. Remove the old Approach trigger so the comparison controls the door. |

The victory condition is part of the graph. Change the conditions feeding State to require a specific encounter, an exit pad or a combination of objectives.

### Configure the player and weapons

**SCENE / KKriegerPara** supplies the starting inventory and weapon settings. Put it below the level's final Add. Use one settings operator per game. The paired Life, Armor and Ammo fields hold starting and maximum amounts. Life X 75 and Life Y 100 give the player 75 health and room to collect 25 more. Respawn supplies the starting point when present. Otherwise the game uses Start Pos.

In an authored game with KKriegerPara, Side Speed, Forward Speed and Backward Speed add velocity every 10 ms. Damping Ground and Damping Air remove a fraction of that velocity on each step. With Forward Speed 0.005 and Damping Ground 0.05, walking speed approaches 0.1 units per step, or 10 units per second. Increase Jump Force to jump higher. Increase Gravity Player to fall faster. The bundled campaign keeps its existing movement settings.

Each bit of Weapons enables one slot. A value of 7 enables slots 0 through 2, selected with keys 1 through 3. Slot 0 has unlimited ammunition. Slots 1, 2–3, 4–5 and 6–7 consume Ammo 0, 1, 2 and 3 respectively. Weapon hits sets damage and reload time is in seconds. A zero value uses the browser defaults of 25 damage and 0.18 seconds. Set the low bit of a weapon's flags to repeat while the fire button is held.

**SCENE / KKriegerEvents** connects each slot to four kinds of named Event branches. Put one KKriegerEvents below the preceding settings or events operator for each kind that you use. Choose **What** and select a named Event for the desired weapon slot.

| What | What the Event supplies |
| --- | --- |
| Weapon optic | The model that follows the player's viewpoint. |
| Weapon shots | The projectile and launch sound. An unassigned shot uses an instant ray in a new game. |
| Weapon miss | The effect at the point where a shot hits a wall. |
| Weapon hit | The effect at the point where a shot hits a monster. |

For an impact effect, stack a small brightly colored mesh, **SplashDamage** and **Event**. Name the Event Impact. Set the damage and range on SplashDamage. Link Impact to Weapon hit for slot 0. The hit now damages nearby enemies. Keep these weapon events off the demo timeline. The game triggers them when it needs them.

**PlaySample** reads a switch, a required switch value and an animation threshold. For a door sound, set the switch to the door's switch, the value to 1 and Animate above zero. A positive Retrigger interval repeats the sound while the condition holds. The sample number refers to an entry in the project’s sound bank. The browser currently supports only the bundled bank.

The browser approximates player movement and projectiles. Some original parameters, including camera damping and weapon reflection, have no effect. See the [operator table](operators.md#scene) for current coverage.

### Display life and ammunition

In the original game, open the **dco.menu** page and find **Print** with the text `life: %3l;`. Follow its material link to **font1.mat**, then **font1.tex**. The **Text** operators draw the alphabet onto a bitmap. The graph multiplies the letters by a metal texture and uses a blurred copy for the outline. **Print** chooses letters from the finished bitmap as the numbers change.

To build a simpler version in a new game, use these steps.

1. Add **BITMAP / Flat**. Set Width and Height to `9` for 512 × 512 pixels. Set the color to black and its alpha to zero.
2. Stack **BITMAP / Text** below Flat and name it *Letters*. Set **Font** to `Times New Roman`, **Size** to `0.099`, **Font mode** to **Page 1** and **internal space** to `0.004`. Enter `a-zA-Z0-9: ` including the final space. The ranges generate individual characters. Enable **Store font in demo** to save their shapes and spacing in the .k file.
3. Create a **Material** named *Ink*. Choose **Unlit** shading, **Alpha** blending, **Double sided** on and **Texture 1** for **Alpha A**. Link **Texture 1** to *Letters*.
4. Add **EFFECT / Print**. Choose *Ink* for **Material** and **Page 1** for **Font mode**. Set both sizes to `0.5`. Enter these two lines.

   ```text
   life: %3l;
   ammo: %3W;
   ```

5. Put **SCENE / Transform** below Print. Set Translate X to `-4.7` and Y to `1.5`. Below Transform put **IPP / Viewport**. Set Translate Z to `-5`, **Clear color** off and **Clear Z-buffer** on. This camera stays still as the player moves.
6. Put the level's own Viewport to the left of the text Viewport on the same row. Widen a **DEMO / Demo** below them to cover both. The first Viewport draws the level. The second keeps that image and draws the letters over it.

The digit after `%` sets the number of places. For example, `%3l;` shows 80 life as `080`. Use `%3a;` for armor, `%3w0;` for ammo pool 0, `%3W;` for the current weapon and `%2s12;` for switch 12. The unlimited weapon displays `inf`. Extra blank lines in Print move the ammo counter down.

### Keep track of the logic

Write a short list of switch numbers for each level. Passage uses 10 for the shutter and portal, 11 for the exit. Reserve 0 for unconditional events, 1 for the original game state and 32–47 for checkpoints. Switches are shared by all copies of a stored section. Place triggers outside the shared section when each copy needs its own switch.

| Operator | What it controls |
| --- | --- |
| **If** | Shows the first input when Switch equals Value and the second otherwise. Useful for a red/green indicator with two mesh inputs. |
| **State** | Writes Value to Switch when Cond. Switch matches Cond. Value. Condition 0 requires no key. |
| **SetIf** | Compares a switch to a value. Compare 4 writes the equality result to Output Switch. Compare 36 tests greater than or equal. |
| **MonsterFlags** | Overrides the first incoming Monster’s Kill Switch, Spawn Switch and flags. |
| **Delay** | Converts a switch into a rising and falling animation variable. |
| **Transform** | Writes scale, rotation and position from static values or animated expressions. |

## 7. Test and share

1. Test each spawn from **Output**. Look back through the doorway as well as forward. A later spawn starts a fresh game, so an earlier trigger may still be off.
2. Turn on **Volumes**. Walk around the edges of posts, across every seam and through the door as it opens. Check that a zone can be reached before its obstacle blocks movement.
3. Change a shared material and verify both copies. **Save** downloads a `.k` document, including its pages and links. **Open** reloads it.
4. To build a standalone player, run the following from the repository root, substituting your saved path.

```sh
cd web
npm run build -- ~/Downloads/Passage.k --player
```

Copy `web/dist/player.html` before the next build replaces it. The builder embeds the project and runtime. The player evaluates supported animation stacks directly from the saved document. The builder does not create a Windows executable.
