/// <reference path="./BiSDK.js" />
const formContext = top.Xrm.Page;
const idTarget = formContext.data.entity.getId().replace(/[{}]/g, "");
const mainGridContainer = document.querySelector(`[data-grid="mainGridContainer"]`);
var viewParent = null;
var viewChild = null;
var configParam = {};
var codeConfig = "";
var arrSelected = new Map();
var grid = null;
var sortState = { parent: null, child: null };
var filterState = { parent: new Map(), child: new Map() };
var pageLoadQueue = Promise.resolve();
var isPageLoading = false;
var hasPendingPageLoad = false;
var lastReorderKey = "";
var closeActiveFilterPopup = null;

window.onload = async () => {
    BiSDK.UI.ClearAlerts();
    BiSDK.UI.Loading.show("Vui lòng chờ trong giây lát...");
    await getConfigWeb();
    viewParent = await getSubgridViewInfo();
    if (configParam["ctt_haschild"]) {
        viewChild = await getSubgridDetail();
    }
    renderHeader();
    BiSDK.UI.Loading.hide();
    await onLoadPage();
    bindFunctionEvent();
}

const getConfigWeb = async () => {
    codeConfig = new URLSearchParams(window.location.search).get("data");
    if (!codeConfig) {
        BiSDK.UI.ShowAlert("Vui lòng config param webresource!", "error", "Thông báo");
        BiSDK.UI.Loading.hide();
        return;
    }
    mainGridContainer.setAttribute("data-id", `mainGrid-${codeConfig}`);

    grid = BiSDK.Grid(codeConfig);
    grid.GridLoading();
    try {
        const rs = await callCustomApi("GetConfigGrid", codeConfig);
        const configData = JSON.parse(rs.Result);
        configParam["ctt_entityname"] = configData["ctt_entityname"];
        configParam["ctt_entitynamechild"] = configData["ctt_entitynamechild"];
        configParam["ctt_haschild"] = configData["ctt_haschild"];
        configParam["ctt_parentlogicalname"] = configData["ctt_parentlogicalname"];
        configParam["ctt_listdieldeditchild"] = configData["ctt_listdieldeditchild"] && configData["ctt_listdieldeditchild"] != "" ? configData["ctt_listdieldeditchild"].split(",") : [];
        configParam["ctt_listfieldedit"] = configData["ctt_listfieldedit"] && configData["ctt_listfieldedit"] != "" ? configData["ctt_listfieldedit"].split(",") : [];
        configParam["ctt_parentlogicalnamefield"] = configData["ctt_parentlogicalnamefield"];
        configParam["ctt_viewid"] = configData["ctt_viewid"];
        configParam["ctt_viewidchild"] = configData["ctt_viewidchild"];
        document.getElementById("label-grid").innerText = configData["ctt_labelgrid"] || "";
    } catch (error) {
        BiSDK.UI.ShowAlert("Vui lòng config Edit Grid Configuration!", "error", "Thông báo");
        BiSDK.UI.Loading.hide();
        return;
    }
}

async function callCustomApi(actionName, data, recordId) {
    const request = {
        ActionName: actionName,
        Data: typeof data === "string" ? data : JSON.stringify(data),
        RecordID: recordId ? recordId : "",

        getMetadata: function () {
            return {
                boundParameter: null,
                operationType: 0,
                operationName: "ctt_ActionHandle",

                parameterTypes: {
                    ActionName: {
                        typeName: "Edm.String",
                        structuralProperty: 1
                    },
                    Data: {
                        typeName: "Edm.String",
                        structuralProperty: 1
                    },
                    RecordID: {
                        typeName: "Edm.String",
                        structuralProperty: 1
                    }
                }
            };
        }
    };

    const response = await top.Xrm.WebApi.online.execute(request);

    if (!response.ok) {
        throw new Error(await response.text());
    }

    return response.json();
}

async function getSubgridViewInfo() {
    const viewId = configParam["ctt_viewid"];
    return BiSDK.Utils.getConfigView(viewId);
}

async function getSubgridDetail() {
    const viewId = configParam["ctt_viewidchild"];
    return BiSDK.Utils.getConfigView(viewId);
}

const renderHeader = () => {
    let totalWitdh = 0;
    let widthBody = document.body.clientWidth;
    let wParent = 0;
    viewParent.forEach(v => { wParent += (v.width + 10) })
    if (viewChild) {
        let wChild = 0;
        viewChild.forEach(v => { wChild += (v.width + 10) })
        totalWitdh = wParent > wChild ? wParent : wChild;
    }
    else {
        totalWitdh = wParent;
    }
    if (totalWitdh > widthBody)
        mainGridContainer.style.width = totalWitdh + 240 + "px";
    else {
        if (widthBody - totalWitdh < 240) {
            mainGridContainer.style.width = "calc(100% + 240px)";
        }
        else {
            mainGridContainer.style.width = "100";
        }
    }

    let html = `<div style="display:flex;align-items: center;">
                    <div style="padding: 5px 5px 5px 17px;">
                        <input class="form-check-input" type="checkbox" id="checkbox-all"
                            style="width: 16px;
                                height: 15px;
                                cursor: pointer;">
                    </div>
                    <div style="width: 40px;"></div>`;
    viewParent.forEach((column, index) => {
        html += `   <div class="header-label1 fw-bold header-grid d365-header-cell"
                        data-level="parent"
                        data-index="${index}"
                        draggable="true"
                        style='
                            width: ${column.width}px;
                            margin:0 5px;
                            overflow: hidden;
                            text-overflow: ellipsis;
                            white-space: nowrap;
                            border: 2px solid white;
                        '
                        title="${column.displayName}"
                    >
                        <span class="d365-header-title">${column.displayName}</span>
                        <span class="d365-sort-icon">${sortState.parent?.index === index ? (sortState.parent.direction === "asc" ? "▲" : "▼") : ""}</span>
                        <span class="d365-filter-icon ${filterState.parent.has(index) ? "active" : ""}" data-filter-index="${index}" title="Lọc">▾</span>
                        <span class="d365-resize-handle" data-resize-index="${index}"></span>
                    </div>`;
    });
    html += `</div>
            <div style="display: flex;justify-content: flex-end;">
                <div class="header-label1 fw-bold header-grid" style='width: 100px;margin:0 5px;border: 2px solid white;'>Thao tác</div>
            <div>`;
    document.getElementById("headerRow").innerHTML = html;
    bindHeaderInteractions();
}

const bindHeaderInteractions = () => {
    document.querySelectorAll(".d365-header-cell").forEach(header => {
        if (header.dataset.interactionsBound === "true") return;
        header.dataset.interactionsBound = "true";

        const level = header.dataset.level;
        const index = Number(header.dataset.index);

        header.querySelector(".d365-header-title")?.addEventListener("click", () => {
            toggleSort(level, index);
        });

        header.querySelector(".d365-filter-icon")?.addEventListener("click", event => {
            event.stopPropagation();
            showFilterPopup(header, level, index).catch(error => {
                BiSDK.UI.ShowAlert(error.message || String(error), "error", "Thông báo");
            });
        });

        const resizeHandle = header.querySelector(".d365-resize-handle");
        resizeHandle?.addEventListener("mousedown", event => {
            startColumnResize(event, level, index, header);
        });

        header.addEventListener("dragstart", event => {
            event.dataTransfer.setData("text/plain", `${level}:${index}`);
            event.dataTransfer.effectAllowed = "move";
        });

        header.addEventListener("dragover", event => {
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
        });

        header.addEventListener("drop", event => {
            event.preventDefault();
            const data = event.dataTransfer.getData("text/plain").split(":");
            if (data[0] !== level) return;
            reorderColumns(level, Number(data[1]), index);
        });
    });
}

const toggleSort = (level, index) => {
    const columns = level === "parent" ? viewParent : viewChild;
    if (!columns?.[index]) return;

    if (sortState[level]?.index === index) {
        sortState[level].direction = sortState[level].direction === "asc" ? "desc" : "asc";
    }
    else {
        sortState[level] = { index, direction: "asc" };
    }

    onLoadPage();
}

const showFilterPopup = async (header, level, index) => {
    closeActiveFilterPopup?.();

    const columns = level === "parent" ? viewParent : viewChild;
    const column = columns?.[index];
    if (!column) return;

    const attribute = await _extensionSDK.getMetadataField(column.entityName, column.logicalName);
    column.filterType = normalizeFilterType(attribute.AttributeTypeName);
    const filterType = column.filterType;
    const isLookup = ["lookup", "customer", "owner"].includes(filterType);
    const currentFilter = filterState[level].get(index);
    let currentValue = currentFilter && typeof currentFilter === "object"
        ? currentFilter.value
        : currentFilter || "";
    const filterRecord = {};
    if (filterType === "datetime") {
        currentValue = String(currentValue).slice(0, 10);
        const fieldKey = column.isRelated && column.alias
            ? `${column.alias}.${column.logicalName}`
            : column.logicalName;
        filterRecord[fieldKey] = currentValue
            ? `${currentValue}T00:00:00.000Z`
            : "2000-01-01T00:00:00.000Z";
    }

    const editControl = isLookup
        ? `<div class="d365-lookup-control">
                <input type="hidden" data-field="${column.logicalName}" data-type="${filterType}">
                <div class="d365-lookup-current" style="display:none;">
                    <div class="d365-lookup-name"></div>
                    <button type="button" class="d365-lookup-clear" aria-label="Bỏ chọn">×</button>
                </div>
                <button type="button" class="d365-lookup-open">Chọn bản ghi</button>
            </div>`
        : await BiSDK.UI.FillFieldDataEdit(
            filterRecord,
            column.logicalName,
            column.entityName,
            column.alias,
            column.isRelated
        );
    if (!editControl)
        throw new Error(`Không hỗ trợ lọc kiểu dữ liệu ${filterType || "không xác định"}.`);

    const popup = document.createElement("div");
    popup.className = "d365-filter-popup";
    popup.innerHTML = `
        <div class="d365-filter-heading">
            <span class="d365-filter-title">Lọc theo ${escapeHtml(column.displayName)}</span>
            <span class="d365-filter-mode">${getFilterModeLabel(filterType)}</span>
        </div>
        <div class="d365-filter-control">${editControl}</div>
        <div class="d365-filter-actions">
            <button type="button" class="d365-filter-clear">Xóa lọc</button>
            <button type="button" class="d365-filter-apply">Áp dụng</button>
        </div>`;

    const booleanControl = popup.querySelector('[data-type="boolean"]');
    if (booleanControl) {
        const select = document.createElement("select");
        select.className = "d365-filter-input";
        select.setAttribute("data-field", column.logicalName);
        select.setAttribute("data-type", "boolean");
        select.innerHTML = `
            <option value="">Tất cả</option>
            <option value="true">Có</option>
            <option value="false">Không</option>`;
        select.value = currentValue;
        booleanControl.closest("label").replaceWith(select);
    }

    const fieldControl = popup.querySelector("[data-field]");
    if (fieldControl) {
        if (fieldControl.tagName === "SELECT" &&
            !Array.from(fieldControl.options).some(option => option.value === "")) {
            const emptyOption = document.createElement("option");
            emptyOption.value = "";
            emptyOption.textContent = "Tất cả";
            fieldControl.insertBefore(emptyOption, fieldControl.firstChild);
        }
        fieldControl.value = currentValue;
    }

    if (filterType === "datetime" && fieldControl) {
        fieldControl.type = "date";
        fieldControl.value = currentValue;
    }

    let isLookupDialogOpen = false;
    if (isLookup && fieldControl) {
        fieldControl.value = currentValue;
        if (currentFilter && typeof currentFilter === "object") {
            fieldControl.dataset.entityName = currentFilter.entityName || "";
            popup.querySelector(".d365-lookup-name").textContent = currentFilter.label || "";
            popup.querySelector(".d365-lookup-current").style.display = "flex";
        }

        popup.querySelector(".d365-lookup-open").addEventListener("click", async () => {
            try {
                const lookupTargets = await _extensionSDK.getLookupTargets(
                    column.entityName,
                    column.logicalName,
                    attribute
                );
                isLookupDialogOpen = true;
                const selectedRecords = await top.Xrm.Utility.lookupObjects({
                    allowMultiSelect: false,
                    defaultEntityType: fieldControl.dataset.entityName || lookupTargets[0],
                    entityTypes: lookupTargets
                });
                const selected = selectedRecords?.[0];
                if (selected) {
                    fieldControl.value = selected.id.replace(/[{}]/g, "");
                    fieldControl.dataset.entityName = selected.entityType || lookupTargets[0];
                    popup.querySelector(".d365-lookup-name").textContent = selected.name || "";
                    popup.querySelector(".d365-lookup-current").style.display = "flex";
                }
            }
            catch (error) {
                BiSDK.UI.ShowAlert(error.message || String(error), "error", "Thông báo");
            }
            finally {
                isLookupDialogOpen = false;
            }
        });

        popup.querySelector(".d365-lookup-clear").addEventListener("click", () => {
            fieldControl.value = "";
            fieldControl.dataset.entityName = "";
            popup.querySelector(".d365-lookup-name").textContent = "";
            popup.querySelector(".d365-lookup-current").style.display = "none";
        });
    }

    const rect = header.getBoundingClientRect();
    const popupWidth = 270;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - popupWidth - 8));
    popup.style.left = `${left}px`;
    popup.style.top = `${rect.bottom + 6}px`;
    document.body.appendChild(popup);
    if (rect.bottom + popup.offsetHeight + 12 > window.innerHeight)
        popup.style.top = `${Math.max(8, rect.top - popup.offsetHeight - 6)}px`;

    const closePopup = () => {
        popup.remove();
        document.removeEventListener("pointerdown", handleOutsidePointerDown, true);
        document.removeEventListener("keydown", handlePopupKeyDown, true);
        top.document.removeEventListener("pointerdown", handleOutsidePointerDown, true);
        if (closeActiveFilterPopup === closePopup)
            closeActiveFilterPopup = null;
    };
    const handleOutsidePointerDown = event => {
        if (!isLookupDialogOpen && !popup.contains(event.target))
            closePopup();
    };
    const handlePopupKeyDown = event => {
        if (event.key === "Escape" && !isLookupDialogOpen)
            closePopup();
    };
    document.addEventListener("pointerdown", handleOutsidePointerDown, true);
    document.addEventListener("keydown", handlePopupKeyDown, true);
    top.document.addEventListener("pointerdown", handleOutsidePointerDown, true);
    closeActiveFilterPopup = closePopup;

    const applyFilter = () => {
        const control = popup.querySelector("[data-field]");
        const value = control?.type === "checkbox"
            ? String(control.checked)
            : String(control?.value || "").trim();

        if (value && isLookup) {
            const label = popup.querySelector(".d365-lookup-name")?.textContent.trim() || "";
            const lookupEntityName = control.dataset.entityName || attribute.Targets?.[0] || "";
            filterState[level].set(index, { value, label, entityName: lookupEntityName });
        }
        else if (value) {
            filterState[level].set(index, value);
        }
        else {
            filterState[level].delete(index);
        }

        header.querySelector(".d365-filter-icon")?.classList.toggle("active", Boolean(value));
        closePopup();
        onLoadPage();
    };
    popup.querySelector(".d365-filter-apply").addEventListener("click", applyFilter);
    popup.querySelector(".d365-filter-clear").addEventListener("click", () => {
        filterState[level].delete(index);
        header.querySelector(".d365-filter-icon")?.classList.remove("active");
        closePopup();
        onLoadPage();
    });
}

const getFilterModeLabel = filterType => {
    if (["string", "memo"].includes(filterType)) return "Chứa nội dung";
    if (filterType === "datetime") return "Theo ngày";
    if (["lookup", "customer", "owner"].includes(filterType)) return "Chọn bản ghi";
    if (["picklist", "state", "status", "boolean"].includes(filterType)) return "Chọn giá trị";
    return "Giá trị chính xác";
}

const normalizeFilterType = value => String(value || "")
    .toLowerCase()
    .replace(/type$/, "");

const startColumnResize = (event, level, index, header) => {
    event.preventDefault();
    event.stopPropagation();
    const columns = level === "parent" ? viewParent : viewChild;
    if (!columns?.[index]) return;

    const startX = event.clientX;
    const startWidth = columns[index].width;
    header.classList.add("resizing");

    const onMouseMove = moveEvent => {
        const width = Math.max(60, startWidth + moveEvent.clientX - startX);
        columns[index].width = width;
        header.style.width = `${width}px`;
        document.querySelectorAll(`[data-column-index="${index}"][data-column-level="${level}"]`)
            .forEach(element => element.style.width = `${width}px`);
    };

    const onMouseUp = () => {
        header.classList.remove("resizing");
        document.removeEventListener("mousemove", onMouseMove);
        document.removeEventListener("mouseup", onMouseUp);
    };

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
}

const reorderColumns = (level, fromIndex, toIndex) => {
    const columns = level === "parent" ? viewParent : viewChild;
    if (!columns || fromIndex === toIndex) return;

    const reorderKey = `${level}:${fromIndex}:${toIndex}`;
    if (lastReorderKey === reorderKey) return;
    lastReorderKey = reorderKey;

    const [column] = columns.splice(fromIndex, 1);
    columns.splice(toIndex, 0, column);

    const remapIndex = index => {
        if (index === fromIndex) return toIndex;
        if (fromIndex < toIndex && index > fromIndex && index <= toIndex) return index - 1;
        if (fromIndex > toIndex && index >= toIndex && index < fromIndex) return index + 1;
        return index;
    };

    if (sortState[level]?.index != null) {
        sortState[level].index = remapIndex(sortState[level].index);
    }

    const remappedFilters = new Map();
    filterState[level].forEach((value, index) => {
        remappedFilters.set(remapIndex(index), value);
    });
    filterState[level] = remappedFilters;

    if (level === "parent") {
        renderHeader();
    }
    onLoadPage();
    setTimeout(() => {
        lastReorderKey = "";
    }, 0);
}

const escapeHtml = value => String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const onLoadPage = async () => {
    if (isPageLoading) {
        hasPendingPageLoad = true;
        return;
    }

    isPageLoading = true;
    BiSDK.UI.Loading.show("Vui lòng chờ trong giây lát...");

    try {
        hasPendingPageLoad = false;
        pageLoadQueue = genderUI();
        await pageLoadQueue;
        await grid.GridLoaded();
    }
    catch (error) {
        hasPendingPageLoad = false;
        BiSDK.UI.ShowAlert(error?.message || String(error), "error", "Thông báo");
    }
    finally {
        isPageLoading = false;
        BiSDK.UI.Loading.hide();

        if (hasPendingPageLoad) {
            hasPendingPageLoad = false;
            onLoadPage();
        }
    }
}

const genderUI = async () => {
    document.getElementById("mainContent").innerHTML = "";
    const dataParent = await getDataParent();
    if (dataParent.entities.length > 0) {
        const uniqueParentRecords = [...new Map(
            dataParent.entities.map(record => [
                record[`${configParam["ctt_entityname"]}id`],
                record
            ])
        ).values()];

        for (const record of uniqueParentRecords) {
            let dataChild = null;
            if (configParam["ctt_haschild"])
                dataChild = await getDataDetail(record[`${configParam["ctt_entityname"]}id`]);
            //render data parent
            let html = `<div class="parent-group">
                            <div class="g-0 p-3 align-items-center parent-row hover-bg" style="display: flex;justify-content: space-between;padding-top: 10px !important;padding-bottom: 10px !important;" data-id="${codeConfig}-parent" ondblclick="navigateToRecord('${configParam["ctt_entityname"]}','${record[`${configParam["ctt_entityname"]}id`]}')">
                                <div style="display: flex;align-items: center;">
                                    <div style="padding: 5px 15px 5px 5px;">
                                        <input class="form-check-input check-box-row parent" data-entityname="${configParam["ctt_entityname"]}" type="checkbox" id="${record[`${configParam["ctt_entityname"]}id`]}"
                                        style="width: 16px;
                                            height: 15px;
                                            cursor: pointer;"
                                        >
                                    </div>
                                    <div data-record-parent='${JSON.stringify(record)}' style="display:none" class="has-record"></div>
                                    <div class="align-items-center" style="width: 40px;opacity:${configParam["ctt_haschild"] && dataChild.entities.length > 0 ? "1" : "0"}" onclick="toggleDetail('detail-${record[`${configParam["ctt_entityname"]}id`]}', this)">
                                        <i class="bi bi-chevron-right chevron-icon rotate me-3"></i>
                                    </div>`;
            for (const [columnIndex, column] of viewParent.entries()) {
                let htmlField = "";
                if (!column.isRelated && configParam["ctt_listfieldedit"].includes(column.logicalName)) {
                    htmlField = await BiSDK.UI.FillFieldDataEdit(record, column.logicalName, column.entityName, column.alias, column.isRelated);
                }
                else {
                    htmlField = await BiSDK.UI.FillFieldData(record, column.logicalName, column.entityName, column.alias, column.isRelated);
                }
                html += `    <div class="text-dark parent-field" data-column-level="parent" data-column-index="${columnIndex}" style="width: ${column.width}px;margin:0 5px;">
                                ${htmlField}
                            </div>`;
            }
            html += `           </div>`;
            if (configParam["ctt_listfieldedit"].length > 0) {
                html += `       <div class="fw-medium" style="width:100px;display:flex;align-items: center;justify-content: flex-end;">
                                    <div data-idbutton-save="button-grid-save-${codeConfig}" class="action-tion" style="display: inline-block;
                                        padding: 5px 10px;
                                        cursor: pointer;
                                        border-radius: 5px;
                                        margin:0 5px;
                                        "
                                        onclick="saveParentRecord('${record[`${configParam["ctt_entityname"]}id`]}',this)"
                                    >
                                        <i class="bi bi-floppy"></i>
                                    </div>
                                    <div class="action-tion" style="display: inline-block;
                                        padding: 5px 10px;
                                        cursor: pointer;
                                        border-radius: 5px;
                                        margin:0 5px;
                                        "
                                        onclick="openViewRecord('${configParam["ctt_entityname"]}','${record[`${configParam["ctt_entityname"]}id`]}')"
                                        >
                                            <i class="bi bi-eye"></i>
                                    </div>
                                </div>`;
            }
            else {
                html += `       <div class="fw-medium" style="width:100px;display: flex;align-items: center;justify-content: flex-end;">
                                    <div class="action-tion" style="display: inline-block;
                                        padding: 5px 10px;
                                        cursor: pointer;
                                        border-radius: 5px;
                                        margin:0 5px;
                                        "
                                        onclick="openViewRecord('${configParam["ctt_entityname"]}','${record[`${configParam["ctt_entityname"]}id`]}')"
                                    >
                                        <i class="bi bi-eye"></i>
                                    </div>
                                </div>`;
            }
            html += `       </div>`;
            if (configParam["ctt_haschild"]) {
                dataChild = await getDataDetail(record[`${configParam["ctt_entityname"]}id`]);
                if (dataChild.entities.length > 0) {
                    //render header child
                    html += `<div class="collapse show" id="detail-${record[`${configParam["ctt_entityname"]}id`]}">
                            <div class="sub-grid-container py-3 border-top border-left-indicator">
                                <div class="g-0 mb-1 border-bottom header-label" style="flex-wrap: unset;margin-left: 90px;align-items: center;display: flex;justify-content: space-between;" >
                                    <div style="padding: 5px 5px 5px 17px;">
                                        <input class="form-check-input" type="checkbox" id="checkbox-all-child"
                                            style="width: 16px;
                                                height: 15px;
                                                cursor: pointer;">
                                    </div>  
                                    <div style="display:flex;alight-item:center;">`;
                    for (const [columnIndex, column] of viewChild.entries()) {
                        html += `       <div class="px-3 py-2 header-grid d365-header-cell"
                                            data-level="child"
                                            data-index="${columnIndex}"
                                            draggable="true"
                                            style="
                                                width: ${column.width}px;
                                                margin:0 5px;
                                                overflow: hidden;
                                                text-overflow: ellipsis;
                                                border: 2px solid white;
                                                white-space: nowrap;" title="${column.displayName}
                                            "
                                        >
                                                <span class="d365-header-title">${column.displayName}</span>
                                                <span class="d365-sort-icon">${sortState.child?.index === columnIndex ? (sortState.child.direction === "asc" ? "▲" : "▼") : ""}</span>
                                                <span class="d365-filter-icon ${filterState.child.has(columnIndex) ? "active" : ""}" data-filter-index="${columnIndex}" title="Lọc">▾</span>
                                                <span class="d365-resize-handle" data-resize-index="${columnIndex}"></span>
                                        </div>`;
                    }
                    html += `       </div>
                                    <div style="display: flex;justify-content: flex-end;">
                                        <div class="px-3 py-2 header-grid" style="width:100px;margin:0 5px;border: 2px solid white;">Thao tác</div>
                                    </div>
                                </div>`;
                    //render data child
                    const uniqueChildRecords = [...new Map(
                        dataChild.entities.map(subRecord => [
                            subRecord[`${configParam["ctt_entitynamechild"]}id`],
                            subRecord
                        ])
                    ).values()];

                    for (const subRecord of uniqueChildRecords) {
                        html += `<div class="g-0 px-3 py-2 mx-5 align-items-center child-row border-bottom" style="margin-left: 90px !important;align-items: center;display: flex;justify-content: space-between;margin-right:0 !important" data-id="${codeConfig}-child" ondblclick="navigateToRecord('${configParam["ctt_entitynamechild"]}','${subRecord[`${configParam["ctt_entitynamechild"]}id`]}')">
                                <div data-record-child='${JSON.stringify(subRecord)}' style="display:none" class="has-record"></div>
                                 <div style="padding: 5px 15px 5px 5px;">
                                        <input class="form-check-input check-box-row child" data-entityName="${configParam["ctt_entitynamechild"]}" type="checkbox" id="${subRecord[`${configParam["ctt_entitynamechild"]}id`]}"
                                        style="width: 16px;
                                            height: 15px;
                                            cursor: pointer;"
                                        >
                                    </div>   
                                <div style="display:flex;alight-item:center;">`;
                        for (const [columnIndex, column] of viewChild.entries()) {
                            let htmlField = "";
                            if (!column.isRelated && configParam["ctt_listdieldeditchild"].includes(column.logicalName)) {
                                htmlField = await BiSDK.UI.FillFieldDataEdit(subRecord, column.logicalName, column.entityName, column.alias, column.isRelated);
                            }
                            else {
                                htmlField = await BiSDK.UI.FillFieldData(subRecord, column.logicalName, column.entityName, column.alias, column.isRelated);
                            }
                            html += `<div class="fw-medium child-field" data-column-level="child" data-column-index="${columnIndex}" style="width: ${column.width}px;margin:0 5px;">
                                    ${htmlField}
                                </div>`;
                        }
                        html += `</div>
                                    <div style="display: flex;justify-content: flex-end;">`;
                        if (configParam["ctt_listdieldeditchild"].length > 0) {
                            html += `<div class="fw-medium" style="width:100px;display:flex;align-items: center;justify-content: flex-end;">
                                        <div data-idbutton-save="button-grid-save-${codeConfig}" class="action-tion" style="display: inline-block;
                                            padding: 5px 10px;
                                            cursor: pointer;
                                            border-radius: 5px;
                                            margin:0 5px;
                                            "
                                            onclick="saveChildRecord('${subRecord[`${configParam["ctt_entitynamechild"]}id`]}',this)"
                                        >
                                            <i class="bi bi-floppy"></i>
                                        </div>
                                        <div class="action-tion" style="display: inline-block;
                                            padding: 5px 10px;
                                            cursor: pointer;
                                            border-radius: 5px;
                                            margin:0 5px;
                                            "
                                            onclick="openViewRecord('${configParam["ctt_entitynamechild"]}','${subRecord[`${configParam["ctt_entitynamechild"]}id`]}')"
                                            >
                                                <i class="bi bi-eye"></i>
                                        </div>
                                    </div>`;
                        }
                        else {
                            html += `<div class="fw-medium" style="width:100px;display: flex;justify-content: flex-end;">
                                        <div class="action-tion" style="display: inline-block;
                                            padding: 5px 10px;
                                            cursor: pointer;
                                            border-radius: 5px;
                                            margin:0 5px;
                                            "
                                            onclick="openViewRecord('${configParam["ctt_entitynamechild"]}','${subRecord[`${configParam["ctt_entitynamechild"]}id`]}')"
                                            >
                                                <i class="bi bi-eye"></i>
                                        </div>
                                    </div>`;
                        }
                        html += `</div></div>`;
                    }
                    html += `</div>
                    </div>`;
                }
            }
            html += `</div>`;

            document.getElementById("mainContent").insertAdjacentHTML("beforeend", html);
        }
    }
    else {
        let html = `<div class="g-0 p-3 align-items-center parent-row hover-bg" style="flex-wrap:unset;text-align: center;">
                        Không có dữ liệu để hiển thị
                    </div>`;
        document.getElementById("mainContent").insertAdjacentHTML("beforeend", html);
        for (let index = 0; index < document.getElementsByClassName("button-grid").length; index++) {
            const element = document.getElementsByClassName("button-grid")[index];
            element.style.display = "none";
        }
    }

    const renderedRecordIds = new Set();
    document.querySelectorAll(".check-box-row.parent").forEach(checkbox => {
        if (renderedRecordIds.has(checkbox.id)) {
            checkbox.closest(".parent-group")?.remove();
            return;
        }
        renderedRecordIds.add(checkbox.id);
    });

    const renderedChildIds = new Set();
    document.querySelectorAll(".check-box-row.child").forEach(checkbox => {
        if (renderedChildIds.has(checkbox.id)) {
            checkbox.closest(".child-row")?.remove();
            return;
        }
        renderedChildIds.add(checkbox.id);
    });

    bindHeaderInteractions();

    for (let index = 0; index < document.getElementsByClassName("header-grid").length; index++) {
        const element = document.getElementsByClassName("header-grid")[index];
        element.addEventListener("mouseenter", () => {
            element.style.borderColor = "rgb(15, 108, 189)";
        });

        element.addEventListener("mouseleave", () => {
            element.style.borderColor = "white";
        });
    }

    for (let index = 0; index < document.getElementsByClassName("action-tion").length; index++) {
        const element = document.getElementsByClassName("action-tion")[index];
        element.addEventListener("mouseenter", () => {
            element.style.background = "#cccccc";
        });

        element.addEventListener("mouseleave", () => {
            element.style.background = "transparent";
        });
    }

    BiSDK.UI.Loading.hide();
    BiSDK.Grid(codeConfig).GridLoaded();
    return;
}

const navigateToRecord = (entityName, id) => {
    top.Xrm.Navigation.navigateTo({
        pageType: "entityrecord",
        entityName: entityName,
        entityId: id
    });
}

const bindFunctionEvent = () => {
    const entityName = configParam["ctt_entityname"];
    const buttonNew = document.getElementById("button-grid-new");
    const buttonSave = document.getElementById("button-grid-save");
    const buttonDelete = document.getElementById("button-grid-delete");
    const buttonDeactivate = document.getElementById("button-grid-deactivate");
    const buttonRefresh = document.getElementById("button-grid-refresh");

    buttonNew.classList.add(`button-grid-new-${codeConfig}`);
    top[`button-grid-new-${codeConfig}`] = true;
    buttonNew.addEventListener("click", async () => {
        let _data = {};
        _data[configParam["ctt_parentlogicalname"]] = idTarget;
        _data[configParam["ctt_parentlogicalname"] + "name"] = formContext.data.entity.getPrimaryAttributeValue();
        _data[configParam["ctt_parentlogicalname"] + "type"] = formContext.data.entity.getEntityName();

        const result = await top.Xrm.Navigation.navigateTo(
            {
                pageType: "entityrecord",
                entityName: entityName,
                data: _data
            },
            {
                target: 2
            }
        );
        const savedRecord = result?.savedEntityReference?.[0];
        if (!savedRecord?.id) {
            return;
        }

        onLoadPage();
    });

    buttonSave.classList.add(`button-grid-save-${codeConfig}`);
    top[`button-grid-save-${codeConfig}`] = true;
    buttonSave.addEventListener("click", saveAllRecord);

    buttonRefresh.classList.add(`button-grid-refresh-${codeConfig}`);
    buttonRefresh.addEventListener("click", () => {
        onLoadPage();
    });

    buttonDelete.classList.add(`button-grid-delete-${codeConfig}`);
    top[`button-grid-delete-${codeConfig}`] = true;
    buttonDelete.style.display = "none";
    buttonDelete.onclick = () => { handleClickDelete() };

    buttonDeactivate.classList.add(`button-grid-deactivate-${codeConfig}`);
    top[`button-grid-deactivate-${codeConfig}`] = true;
    buttonDeactivate.style.display = "none";
    buttonDeactivate.onclick = () => { handleClickDeactivate() };

    for (let item of document.getElementsByClassName("check-box-row")) {
        item.addEventListener("change", (e) => {
            if (e.target.checked) {
                const entityName = item.getAttribute("data-entityName");
                arrSelected.set(e.target.id, entityName);
            }
            else {
                arrSelected.delete(e.target.id);
                if (item.classList.value.indexOf("child") != -1)
                    document.getElementById("checkbox-all-child").checked = false;
                else
                    document.getElementById("checkbox-all").checked = false;
            }

            handleButtonDeleteAndDeactivate(buttonDelete, buttonDeactivate);
            top["arrSelected"] = arrSelected;
        })
    }

    document.getElementById("checkbox-all")?.addEventListener("change", (e) => {
        if (e.target.checked) {
            for (let item of document.getElementsByClassName("check-box-row")) {
                if (item.classList.value.indexOf("parent") != -1) {
                    const entityName = item.getAttribute("data-entityName");
                    item.checked = true;
                    arrSelected.set(item.id, entityName);
                }
            }
        }
        else {
            for (let item of document.getElementsByClassName("check-box-row")) {
                if (item.classList.value.indexOf("parent") != -1) {
                    item.checked = false;
                    arrSelected.delete(item.id);
                }
            }
        }

        handleButtonDeleteAndDeactivate(buttonDelete, buttonDeactivate);
        top["arrSelected"] = arrSelected;
    })

    document.getElementById("checkbox-all-child")?.addEventListener("change", (e) => {
        if (e.target.checked) {
            for (let item of document.getElementsByClassName("check-box-row")) {
                if (item.classList.value.indexOf("child") != -1) {
                    const entityName = item.getAttribute("data-entityName");
                    item.checked = true;
                    arrSelected.set(item.id, entityName);
                }
            }
        }
        else {
            for (let item of document.getElementsByClassName("check-box-row")) {
                if (item.classList.value.indexOf("child") != -1) {
                    item.checked = false;
                    arrSelected.delete(item.id);
                }
            }
        }

        handleButtonDeleteAndDeactivate(buttonDelete, buttonDeactivate);
        top["arrSelected"] = arrSelected;
    })
}

const handleButtonDeleteAndDeactivate = (buttonDelete, buttonDeactivate) => {
    if (arrSelected.size > 0 && top[`button-grid-delete-${codeConfig}`] == true) {
        buttonDelete.style.display = "flex";
    }
    else {
        buttonDelete.style.display = "none";
    }

    if (arrSelected.size > 0 && top[`button-grid-deactivate-${codeConfig}`] == true) {
        buttonDeactivate.style.display = "flex";
    }
    else {
        buttonDeactivate.style.display = "none";
    }
}

const saveAllRecord = async () => {
    try {
        BiSDK.UI.Loading.show("Vui lòng chờ...");
        const allInput = document.getElementsByClassName("check-box-row");

        await Promise.all(
            [...allInput].map(async (item) => {
                const entityName = item.getAttribute("data-entityName");
                const el = findElementFieldDataId(item);

                const objData = await BiSDK.Utils.GetDataFields(entityName, el);
                return BiSDK.WebApi.updateRecord(entityName, item.id, objData);
            })
        );

        BiSDK.UI.ShowAlert("Thành công", "success", "Thông báo");
        BiSDK.UI.Loading.hide();
    }
    catch (error) {
        BiSDK.UI.ShowAlert(error.message, "error", "Thông báo");
        BiSDK.UI.Loading.hide();
    }
}

const findElementFieldDataId = (element) => {
    if (!element) return null;

    if (element.querySelector(`[data-idbutton-save="button-grid-save-${codeConfig}"]`)) {
        return element.querySelector(`[data-idbutton-save="button-grid-save-${codeConfig}"]`);
    }

    return findElementFieldDataId(element.parentElement);
}

const handleClickDelete = () => {
    BiSDK.UI.Modal.show({
        title: "Xác nhận",
        content: "Bạn có chắc muốn xóa?",
        width: 300,
        saveCallback: async () => {
            BiSDK.UI.Loading.global.show();
            const promises = [];

            for (const id of arrSelected.keys()) {
                const entityName = arrSelected.get(id);
                promises.push(
                    BiSDK.WebApi.deleteRecord(entityName, id)
                );
            }

            await Promise.all(promises);

            BiSDK.UI.Loading.global.hide();
            onLoadPage();
        }
    })
}

const handleClickDeactivate = () => {
    BiSDK.UI.Modal.show({
        title: "Xác nhận",
        content: "Bạn có chắc muốn Deactivate?",
        width: 300,
        saveCallback: async () => {
            BiSDK.UI.Loading.global.show();
            const promises = [];
            let objectState = {
                "statecode": 1,
                "statuscode": 2
            };
            for (const id of arrSelected.keys()) {
                const entityName = arrSelected.get(id);
                promises.push(
                    BiSDK.WebApi.updateRecord(entityName, id, objectState)
                );
            }

            await Promise.all(promises);

            BiSDK.UI.Loading.global.hide();
            onLoadPage();
        }
    })
}

const saveParentRecord = async (id, element) => {
    try {
        BiSDK.UI.Loading.show("Vui lòng chờ...");
        const entityName = configParam["ctt_entityname"];
        const objData = await BiSDK.Utils.GetDataFields(entityName, element);
        await BiSDK.WebApi.updateRecord(entityName, id, objData);
        BiSDK.UI.ShowAlert("Thành công", "success", "Thông báo");
        BiSDK.UI.Loading.hide();
    }
    catch (error) {
        BiSDK.UI.ShowAlert(error.message, "error", "Thông báo");
        BiSDK.UI.Loading.hide();
    }
}

const saveChildRecord = async (id, element) => {
    try {
        BiSDK.UI.Loading.show("Vui lòng chờ...");
        const entityName = configParam["ctt_entitynamechild"];
        const objData = await BiSDK.Utils.GetDataFields(entityName, element);
        await BiSDK.WebApi.updateRecord(entityName, id, objData);
        BiSDK.UI.ShowAlert("Thành công", "success", "Thông báo");
        BiSDK.UI.Loading.hide();
    }
    catch (error) {
        BiSDK.UI.ShowAlert(error.message, "error", "Thông báo");
        BiSDK.UI.Loading.hide();
    }
}

const applyGridFetchOptions = (fetchXml, level) => {
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(fetchXml, "text/xml");
    const fetchNode = xmlDoc.getElementsByTagName("fetch")[0];
    if (!fetchNode) return fetchXml;

    const entityNode = fetchNode.getElementsByTagName("entity")[0];
    entityNode?.querySelectorAll("order").forEach(order => order.remove());

    const sort = sortState[level];
    const columns = level === "parent" ? viewParent : viewChild;
    if (sort && columns?.[sort.index]) {
        const column = columns[sort.index];
        const order = xmlDoc.createElement("order");
        order.setAttribute("attribute", column.logicalName);
        order.setAttribute("descending", sort.direction === "desc" ? "true" : "false");

        if (column.alias)
            order.setAttribute("entityname", column.alias);

        entityNode?.appendChild(order);
    }

    if (entityNode && filterState[level].size > 0) {
        const filterNode = xmlDoc.createElement("filter");
        filterNode.setAttribute("type", "and");

        for (const [index, value] of filterState[level]) {
            const column = columns?.[index];
            if (!column) continue;

            const filterValue = value && typeof value === "object" ? value.value : value;
            if (!filterValue) continue;

            const condition = xmlDoc.createElement("condition");
            condition.setAttribute("attribute", column.logicalName);
            const filterType = normalizeFilterType(column.filterType || column.attributeType);
            if (["string", "memo"].includes(filterType)) {
                condition.setAttribute("operator", "like");
                condition.setAttribute("value", `%${filterValue}%`);
            }
            else if (filterType === "datetime") {
                const dateValue = String(filterValue).slice(0, 10);
                if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue))
                    throw new Error("Ngày giờ lọc không hợp lệ.");

                condition.setAttribute("operator", "on");
                condition.setAttribute("value", dateValue);
            }
            else {
                condition.setAttribute("operator", "eq");
                condition.setAttribute("value", filterValue);
            }

            if (value && typeof value === "object" && value.entityName)
                condition.setAttribute("uitype", value.entityName);

            if (column.alias)
                condition.setAttribute("entityname", column.alias);

            filterNode.appendChild(condition);
        }

        if (filterNode.childElementCount > 0)
            entityNode.appendChild(filterNode);
    }

    return new XMLSerializer().serializeToString(xmlDoc);
}

const getDataParent = async () => {
    let fetchXml = BiSDK.Utils.addFilterParent(viewParent[0].fetchXml, configParam["ctt_parentlogicalname"], idTarget);
    fetchXml = applyGridFetchOptions(fetchXml, "parent");
    const dataKQSC = await BiSDK.WebApi.retrieveMultipleRecords(configParam["ctt_entityname"], fetchXml);
    return dataKQSC;
}

const getDataDetail = async (idParent) => {
    let fetchXml = BiSDK.Utils.addFilterParent(viewChild[0].fetchXml, configParam["ctt_parentlogicalnamefield"], idParent);
    fetchXml = applyGridFetchOptions(fetchXml, "child");
    return await BiSDK.WebApi.retrieveMultipleRecords(configParam["ctt_entitynamechild"], fetchXml);
}

const openViewRecord = (entityName, id) => {
    const url = top.Xrm.Utility.getGlobalContext().getClientUrl() + `/main.aspx?etn=${entityName}&pagetype=entityrecord&id=${id}`;
    window.open(url, "_blank");
}

function toggleDetail(id, element) {
    const target = document.getElementById(id);
    const icon = element.querySelector('.chevron-icon');
    const bsCollapse = new bootstrap.Collapse(target, { toggle: false });

    if (target.classList.contains('show')) {
        bsCollapse.hide();
        icon.classList.remove('rotate');
    } else {
        bsCollapse.show();
        icon.classList.add('rotate');
    }
}
