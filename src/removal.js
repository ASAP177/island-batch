/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Adapted from Alexis Lours' ltd-save-editor src/lib/mii/ownership/
 * deleteMii, relations, populated and mii/trouble/troubleFields.
 */
import {murmur3_x86_32} from '@alexislours/ltd-savedata';
import {MII_SCHEMA,PLAYER_SCHEMA} from '@alexislours/ltd-savedata/schema';
const OTHER = murmur3_x86_32('Other') >>> 0;
const SECOND_PERSON = murmur3_x86_32('SecondPerson') >>> 0;
const JPJA = murmur3_x86_32('JPja') >>> 0;
const DIR = MII_SCHEMA.Relation.Info.DirectionalInfo;
const UNKNOWN_DIR = MII_SCHEMA.Unknown['0xFA21F70E'];
function writeRelationDirection(mii, dir, meter) {
    if (mii.has(DIR.Meter)) mii.setElement(DIR.Meter, dir, meter);
    if (mii.has(DIR.BaseRelationType)) mii.setElement(DIR.BaseRelationType, dir, OTHER);
    if (mii.has(DIR.BloodType)) mii.setElement(DIR.BloodType, dir, OTHER);
    if (mii.has(DIR.BitFlag)) mii.setElement(DIR.BitFlag, dir, 0);
    if (mii.has(DIR.NickNameToOtherType)) mii.setElement(DIR.NickNameToOtherType, dir, SECOND_PERSON);
    if (mii.has(DIR.SecondPersonRegionLanguageID)) {
        mii.setElement(DIR.SecondPersonRegionLanguageID, dir, JPJA);
    }
    if (mii.has(DIR.ThirdPersonRegionLanguageID)) {
        mii.setElement(DIR.ThirdPersonRegionLanguageID, dir, JPJA);
    }
    if (mii.has(DIR.UpdateTimeRanking)) mii.setElement(DIR.UpdateTimeRanking, dir, 0n);
    if (mii.has(DIR.NameSetBin)) {
        const bytes = mii.getElement(DIR.NameSetBin, dir);
        if (bytes) mii.setElement(DIR.NameSetBin, dir, new Uint8Array(bytes.length));
    }
    if (mii.has(UNKNOWN_DIR)) mii.setElement(UNKNOWN_DIR, dir, false);
}
function isAllZero(bytes) {
    for(let b = 0; b < bytes.length; b++){
        if (bytes[b] !== 0) return false;
    }
    return true;
}
function populatedMiiIndices(mii) {
    if (!mii.has(MII_SCHEMA.Mii.Name.Name)) return [];
    const names = mii.get(MII_SCHEMA.Mii.Name.Name);
    if (mii.has(MII_SCHEMA.Mii.CharInfoEx)) {
        const elements = mii.get(MII_SCHEMA.Mii.CharInfoEx);
        const out = [];
        const limit = Math.min(names.length, elements.length);
        for(let i = 0; i < limit; i++){
            if (!isAllZero(elements[i])) out.push(i);
        }
        return out;
    }
    const out = [];
    for(let i = 0; i < names.length; i++){
        if (names[i].length > 0) out.push(i);
    }
    return out;
}
function f(leaf, perMii = 1) {
    return {
        leaf,
        perMii
    };
}
const TROUBLE_FIELDS = {
    id: f(MII_SCHEMA.Mii.Trouble.Info.Id, 1),
    nextGameTime: f(MII_SCHEMA.Mii.Trouble.Info.NextGameTime, 1),
    endGameTime: f(MII_SCHEMA.Mii.Trouble.Info.EndGameTime, 1),
    targetMii: f(MII_SCHEMA.Mii.Trouble.Info.TargetMiiIndex, 4),
    targetItemType: f(MII_SCHEMA.Mii.Trouble.Info.TargetItemType, 1),
    targetFood: f(MII_SCHEMA.Mii.Trouble.Info.TargetFoodId, 1),
    targetGoods: f(MII_SCHEMA.Mii.Trouble.Info.TargetGoodsId, 1),
    targetCloth: f(MII_SCHEMA.Mii.Trouble.Info.TargetClothId, 1),
    targetCoordinate: f(MII_SCHEMA.Mii.Trouble.Info.TargetCoordinateId, 1),
    targetUgcFood: f(MII_SCHEMA.Mii.Trouble.Info.TargetUgcFoodIndex, 1),
    targetUgcGoods: f(MII_SCHEMA.Mii.Trouble.Info.TargetUgcGoodsIndex, 1),
    targetUgcText: f(MII_SCHEMA.Mii.Trouble.Info.TargetUgcTextIndex, 1),
    targetPreset: f(MII_SCHEMA.Mii.Trouble.Info.TargetPresetIndex, 1),
    mapObjId: f(MII_SCHEMA.Mii.Trouble.Info.TargetMapObject.MapObjectId, 5),
    mapObjX: f(MII_SCHEMA.Mii.Trouble.Info.TargetMapObject.GridPosX, 5),
    mapObjY: f(MII_SCHEMA.Mii.Trouble.Info.TargetMapObject.GridPosY, 5),
    isFirstDemoDone: f(MII_SCHEMA.Mii.Trouble.Info.IsFirstDemoDone, 1),
    childBirthBlockTime: f(MII_SCHEMA.Mii.Trouble.ChildBirthBlockTime, 1)
};
const ITEM_TYPE_VALUES = [
    -1,
    0,
    1,
    2,
    3,
    4,
    5,
    6,
    7
];
const ITEM_TYPE_LABEL_KEY = {
    [-1]: 'invalid',
    0: 'food',
    1: 'goods',
    2: 'cloth',
    3: 'coordinate',
    4: 'mapObject',
    5: 'mapFloor',
    6: 'ugcFood',
    7: 'ugcGoods'
};
const TARGET_FIELD_KEYS = [
    'targetMii',
    'targetItemType',
    'targetFood',
    'targetGoods',
    'targetCloth',
    'targetCoordinate',
    'targetUgcFood',
    'targetUgcGoods',
    'targetUgcText',
    'targetPreset',
    'mapObjId',
    'mapObjX',
    'mapObjY'
];
const NEG_ONE_TARGET_KEYS = new Set([
    'targetMii',
    'targetItemType',
    'targetUgcFood',
    'targetUgcGoods',
    'targetUgcText',
    'targetPreset'
]);
function clearTroubleField(mii, index, key) {
    const f = TROUBLE_FIELDS[key];
    if (!mii.has(f.leaf)) return;
    const fill = NEG_ONE_TARGET_KEYS.has(key) ? -1 : 0;
    for(let s = 0; s < f.perMii; s++){
        try {
            mii.setElement(f.leaf, index * f.perMii + s, fill);
        } catch  {}
    }
}
function clearTroubleSlot(mii, host) {
    if (mii.has(TROUBLE_FIELDS.id.leaf)) mii.setElement(TROUBLE_FIELDS.id.leaf, host, 0);
    for (const fk of TARGET_FIELD_KEYS)clearTroubleField(mii, host, fk);
    if (mii.has(TROUBLE_FIELDS.nextGameTime.leaf)) {
        mii.setElement(TROUBLE_FIELDS.nextGameTime.leaf, host, 0n);
    }
    if (mii.has(TROUBLE_FIELDS.endGameTime.leaf)) {
        mii.setElement(TROUBLE_FIELDS.endGameTime.leaf, host, 0n);
    }
    if (mii.has(TROUBLE_FIELDS.isFirstDemoDone.leaf)) {
        mii.setElement(TROUBLE_FIELDS.isFirstDemoDone.leaf, host, false);
    }
}
const TROUBLE_TARGET_FIELDS = {
    targetMii: [
        'targetMii'
    ],
    targetItemType: [
        'targetItemType'
    ],
    targetFood: [
        'targetFood'
    ],
    targetGoods: [
        'targetGoods'
    ],
    targetCloth: [
        'targetCloth'
    ],
    targetCoordinate: [
        'targetCoordinate'
    ],
    targetUgcFood: [
        'targetUgcFood'
    ],
    targetUgcGoods: [
        'targetUgcGoods'
    ],
    targetUgcText: [
        'targetUgcText'
    ],
    targetPreset: [
        'targetPreset'
    ],
    targetMapObject: [
        'mapObjId',
        'mapObjX',
        'mapObjY'
    ]
};
const INVALID_CLOTH = murmur3_x86_32('Invalid') >>> 0;
const REL = MII_SCHEMA.Relation.Info;
const MII_INDEX_REF_LEAVES = [
    MII_SCHEMA.Mii.MiiMisc.EntryInfo.BloodMiiIndex,
    MII_SCHEMA.Childcare.Pending.ParentMiiIndex,
    MII_SCHEMA.Childcare.Reserve.ParentMiiIndex
];
function clearMiiIndexReferences(mii, miiIndex) {
    for (const leaf of MII_INDEX_REF_LEAVES){
        if (!mii.has(leaf)) continue;
        const refs = mii.get(leaf);
        for(let i = 0; i < refs.length; i++){
            if (refs[i] === miiIndex) mii.setElement(leaf, i, -1);
        }
    }
}
function clearRelations(mii, miiIndex) {
    if (!mii.has(REL.RelationId.Id_a) || !mii.has(REL.RelationId.Id_b)) return;
    const idA = mii.get(REL.RelationId.Id_a);
    const idB = mii.get(REL.RelationId.Id_b);
    const count = Math.min(idA.length, idB.length);
    for(let slot = 0; slot < count; slot++){
        if (idA[slot] === miiIndex || idB[slot] === miiIndex) resetRelationSlot(mii, slot);
    }
}
function resetRelationSlot(mii, slot) {
    mii.setElement(REL.RelationId.Id_a, slot, -1);
    mii.setElement(REL.RelationId.Id_b, slot, -1);
    for (const dir of [
        2 * slot,
        2 * slot + 1
    ])writeRelationDirection(mii, dir, 0);
    if (mii.has(REL.IsFight)) mii.setElement(REL.IsFight, slot, false);
    if (mii.has(REL.TypeSetTime)) mii.setElement(REL.TypeSetTime, slot, 0n);
    if (mii.has(REL.IsNotifiedBloodTypeCouple)) {
        mii.setElement(REL.IsNotifiedBloodTypeCouple, slot, false);
    }
}
function clearTroubleTargeting(mii, miiIndex) {
    const tf = TROUBLE_FIELDS.targetMii;
    if (!mii.has(tf.leaf)) return;
    for (const host of populatedMiiIndices(mii)){
        if (host === miiIndex) continue;
        let hits = false;
        for(let s = 0; s < tf.perMii; s++){
            let target;
            try {
                target = mii.getElement(tf.leaf, host * tf.perMii + s);
            } catch  {
                continue;
            }
            if (target === miiIndex) {
                hits = true;
                break;
            }
        }
        if (hits) clearTroubleSlot(mii, host);
    }
}
function compactSortIndex(mii, miiIndex) {
    const leaf = MII_SCHEMA.Mii.MiiMisc.EntryInfo.SortIndex;
    if (!mii.has(leaf)) return;
    const order = mii.get(leaf);
    const removed = order[miiIndex];
    if (removed === undefined) return;
    for (const i of populatedMiiIndices(mii)){
        if (i === miiIndex) continue;
        if (order[i] > removed) mii.setElement(leaf, i, order[i] - 1);
    }
}
function clearSlot(mii, miiIndex) {
    if (mii.has(MII_SCHEMA.Mii.CharInfoEx)) {
        const bytes = mii.getElement(MII_SCHEMA.Mii.CharInfoEx, miiIndex);
        mii.setElement(MII_SCHEMA.Mii.CharInfoEx, miiIndex, new Uint8Array(bytes.length));
    }
    if (mii.has(MII_SCHEMA.Mii.Name.Name)) mii.setElement(MII_SCHEMA.Mii.Name.Name, miiIndex, '');
    if (mii.has(MII_SCHEMA.Mii.Feeling.FeelingEndGameTime)) {
        mii.setElement(MII_SCHEMA.Mii.Feeling.FeelingEndGameTime, miiIndex, 0n);
    }
    clearTroubleSlot(mii, miiIndex);
}
const HISTORY = PLAYER_SCHEMA.MiiHistory.Info;
const NEWS = PLAYER_SCHEMA.News;
const HISTORY_FIELDS = [
    {
        leaf: HISTORY.DataStringId,
        stride: 1,
        clear: null
    },
    {
        leaf: HISTORY.ItemRawId,
        stride: 1,
        clear: null
    },
    {
        leaf: HISTORY.ItemType,
        stride: 1,
        clear: null
    },
    {
        leaf: HISTORY.MiiHistoryId,
        stride: 1,
        clear: -1n
    },
    {
        leaf: HISTORY.MiiIndexArray,
        stride: 4,
        clear: null
    },
    {
        leaf: HISTORY.Time,
        stride: 1,
        clear: null
    },
    {
        leaf: HISTORY.UgcTextIndex,
        stride: 1,
        clear: null
    }
];
const NEWS_FIELDS = [
    {
        leaf: NEWS.ASVariation,
        stride: 1,
        clear: 0
    },
    {
        leaf: NEWS.BGSetId,
        stride: 1,
        clear: 0
    },
    {
        leaf: NEWS.GeneralNumber,
        stride: 1,
        clear: 0
    },
    {
        leaf: NEWS.IsLock,
        stride: 1,
        clear: false
    },
    {
        leaf: NEWS.NewsId,
        stride: 1,
        clear: 0
    },
    {
        leaf: NEWS.Time,
        stride: 1,
        clear: 0n
    },
    {
        leaf: NEWS.UgcTextId,
        stride: 1,
        clear: 0
    },
    {
        leaf: NEWS.CasterMii.ClothStyle,
        stride: 1,
        clear: INVALID_CLOTH
    },
    {
        leaf: NEWS.CasterMii.MiiIndex,
        stride: 1,
        clear: -1
    },
    {
        leaf: NEWS.ContentMii.ClothStyle,
        stride: 10,
        clear: INVALID_CLOTH
    },
    {
        leaf: NEWS.ContentMii.MiiIndex,
        stride: 10,
        clear: -1
    },
    {
        leaf: NEWS.IntervieweeMii.ASVariation,
        stride: 1,
        clear: 0
    },
    {
        leaf: NEWS.IntervieweeMii.CommentNumber,
        stride: 1,
        clear: 0
    },
    {
        leaf: NEWS.IntervieweeMii.MiiIndex,
        stride: 1,
        clear: -1
    },
    {
        leaf: NEWS.TextOnlyMii.MiiIndex,
        stride: 1,
        clear: -1
    },
    {
        leaf: NEWS.ItemInfo.PresetItemId,
        stride: 1,
        clear: 0
    },
    {
        leaf: NEWS.ItemInfo.UgcItemIndex,
        stride: 1,
        clear: -1
    }
];
function compactRing(player, entryCount, survives, fields) {
    const survivors = [];
    for(let e = 0; e < entryCount; e++){
        if (survives(e)) survivors.push(e);
    }
    if (survivors.length === entryCount) return survivors.length;
    for (const { leaf, stride, clear } of fields){
        if (!player.has(leaf)) continue;
        const arr = player.get(leaf);
        const kept = [];
        for (const e of survivors){
            for(let s = 0; s < stride; s++)kept.push(arr[e * stride + s]);
        }
        for(let i = 0; i < kept.length; i++)player.setElement(leaf, i, kept[i]);
        if (clear !== null) {
            for(let i = survivors.length * stride; i < entryCount * stride; i++){
                player.setElement(leaf, i, clear);
            }
        }
    }
    return survivors.length;
}
function compactMiiHistory(player, miiIndex) {
    if (!player.has(HISTORY.MiiHistoryId) || !player.has(HISTORY.MiiIndexArray)) return;
    const ids = player.get(HISTORY.MiiHistoryId);
    const refs = player.get(HISTORY.MiiIndexArray);
    const survives = (e)=>{
        if (ids[e] === -1n) return false;
        for(let s = 0; s < 4; s++){
            if (refs[e * 4 + s] === miiIndex) return false;
        }
        return true;
    };
    compactRing(player, ids.length, survives, HISTORY_FIELDS);
}
const NEWS_REF_LEAVES = [
    NEWS.CasterMii.MiiIndex,
    NEWS.IntervieweeMii.MiiIndex,
    NEWS.TextOnlyMii.MiiIndex
];
function compactNews(player, miiIndex, candidates) {
    if (!player.has(NEWS.NewsId)) return;
    const newsId = player.get(NEWS.NewsId);
    const content = player.has(NEWS.ContentMii.MiiIndex) ? player.get(NEWS.ContentMii.MiiIndex) : null;
    const survives = (e)=>{
        if (newsId[e] === 0) return false;
        if (content) {
            for(let s = 0; s < 10; s++){
                if (content[e * 10 + s] === miiIndex) return false;
            }
        }
        return true;
    };
    const survivorCount = compactRing(player, newsId.length, survives, NEWS_FIELDS);
    for (const leaf of NEWS_REF_LEAVES){
        if (!player.has(leaf)) continue;
        const arr = player.get(leaf);
        for(let i = 0; i < survivorCount; i++){
            if (arr[i] === miiIndex) player.setElement(leaf, i, randomMii(candidates));
        }
    }
}
function randomMii(candidates) {
    if (candidates.length === 0) return -1;
    return candidates[0];
}
const INTERIOR = PLAYER_SCHEMA.Player.InteriorRoomStyleInfo;
const STYLE_HASH_TO_INTERIOR = new Map();
for (const [name, entry] of Object.entries(INTERIOR)){
    if (entry && entry.OwnNum) STYLE_HASH_TO_INTERIOR.set(murmur3_x86_32(name) >>> 0, entry);
}
function recoverInteriorStyles(player, styleHashes, nowSec) {
    for (const hash of styleHashes){
        const entry = STYLE_HASH_TO_INTERIOR.get(hash >>> 0);
        if (!entry || !player.has(entry.OwnNum)) continue;
        const owned = player.get(entry.OwnNum) ?? 0;
        player.set(entry.OwnNum, owned + 1);
        if (player.has(entry.LastObtainedSec)) player.set(entry.LastObtainedSec, nowSec);
    }
}

export function removeRefs(mii,player,i,style,active){
  clearRelations(mii,i);
  clearMiiIndexReferences(mii,i);
  clearTroubleTargeting(mii,i);
  if(active)compactSortIndex(mii,i);
  clearSlot(mii,i);
  compactMiiHistory(player,i);
  compactNews(player,i,populatedMiiIndices(mii));
  if(style)recoverInteriorStyles(player,[style],BigInt(Math.floor(Date.now()/1000)));
}
