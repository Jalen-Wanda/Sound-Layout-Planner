# SoundPlan — My Equipment guide

## Enter the equipment you have

1. Open the **My equipment** tab. It is available in both Easy mode and Advanced mode.
2. Enter the available quantity beside each equipment model you own or can bring to the event. The groups cover point-source tops, line-array boxes, subwoofers, amplifiers and mixing consoles, plus stage-monitor cabinets. Leave models you do not have at `0`.
3. Turn on **Use my inventory to limit this plan**. SoundPlan will compare your stock with the equipment recommendation and allocate only what is available.
4. Return to **Plan** to see the updated 3D venue or 2D floor plan. The live availability cards show allocated quantity, recommendation, shortage and surplus.

## Easy mode and Advanced mode

Easy mode automatically prefers the model with the largest quantity in your entered stock for each equipment category. If no stock is entered for a category, it uses the normal starter model. Advanced mode lets you select a specific model and edit its technical specifications.

For accurate allocation, the selected model must match the model you counted in the inventory. For example, stock entered under **15-inch passive sub** is not treated as stock for **18-inch passive sub**.

## What SoundPlan does with the quantities

- Main speakers are kept as a left/right pair when possible. If only one top is available, it is placed as a centred mono main.
- Delay speakers are allocated in balanced pairs rather than showing an incomplete left/right row.
- Line-array boxes are divided evenly between left and right hangs. An odd spare cabinet is held back so the hangs remain balanced.
- Subwoofers are capped to available stock. A cardioid arrangement is only kept when enough cabinets are available for a complete group; otherwise SoundPlan falls back to a forward-facing cluster and displays a warning.
- Physical stage-monitor cabinets are separate from monitor mixes (mixer aux sends). By default, one cabinet is planned per monitor mix; Advanced mode lets you change that cabinet count. Multiple cabinets can share an available monitor mix.
- Amplifier and mixer availability are checked and shown as shortages where applicable. Required amplifier counts and power estimates are recalculated for the allocated speaker deployment.

## Save and share

Inventory is saved in this browser and included in named project snapshots and JSON exports. Use **Save project** to keep a local named copy, or **Export JSON** to move the plan and its inventory to another browser/device. Browser-local saves do not automatically synchronize across devices.

## Important assumptions

SoundPlan uses generic example equipment specifications. Choose the closest matching model and verify all technical specifications against manufacturer documentation. Inventory allocation is a planning aid; it does not validate rigging, amplifier compatibility, electrical capacity, safe SPL, or actual acoustic coverage.
